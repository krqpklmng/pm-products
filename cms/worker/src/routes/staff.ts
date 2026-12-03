import { buildClaims, moduleState } from "@pm/shared";
import type { ProductCtx, ProductUser } from "../context";
import { fail, MANAGERS, ok, ROLES, USERNAME, type Result } from "./http";

interface CreateBody { username?: string; password?: string; role?: string; name?: string; tenant?: string; designation?: string }

/** Owners/superadmins add staff. Tenant always comes from the caller's token. Enforces the staff limit. */
export async function handleStaffCreate(ctx: ProductCtx, user: ProductUser, b: CreateBody): Promise<Result> {
  if (!MANAGERS.includes(user.role)) return fail(403, "not_allowed");
  const username = (b.username ?? "").trim().toLowerCase();
  const role = b.role ?? "";
  const name = (b.name ?? "").trim() || username;
  if (!USERNAME.test(username)) return fail(400, "bad_username");
  if (!b.password || b.password.length < 6) return fail(400, "weak_password", { min: 6 });
  if (!ROLES.includes(role)) return fail(400, "bad_role");
  if (b.designation !== undefined && (typeof b.designation !== "string" || b.designation.trim().length > 40)) return fail(400, "bad_designation");
  if (role === "superadmin" && user.role !== "superadmin") return fail(403, "not_allowed");
  const tenant = user.tenant;
  const mirror = await ctx.getMirror(tenant);
  if (!mirror || moduleState(mirror, "core", Date.now()) !== "active") return fail(403, "license_inactive");
  const active = (await ctx.listStaff(tenant)).filter((s) => s.active && s.role !== "coach").length;
  if (active >= mirror.limits.staff) return fail(409, "staff_limit", { limit: mirror.limits.staff });
  let uid: string;
  try {
    uid = await ctx.createUser(`${username}@${tenant}.pos`, b.password, name);
  } catch (e) {
    if (String((e as Error).message).includes("EMAIL_EXISTS")) return fail(409, "username_taken");
    throw e;
  }
  await ctx.writeStaff(tenant, uid, { role, active: true, name, username, ...(b.designation !== undefined ? { designation: b.designation.trim() } : {}), createdBy: user.uid, createdAt: Date.now() });
  await ctx.setClaims(uid, buildClaims({ tenantId: tenant, role, sub: mirror }));
  return ok({ uid });
}

interface UpdateBody { uid?: string; role?: string; active?: boolean; name?: string; password?: string; designation?: string }

/** Change role / deactivate. Claims follow the staff doc. */
export async function handleStaffUpdate(ctx: ProductCtx, user: ProductUser, b: UpdateBody): Promise<Result> {
  if (!MANAGERS.includes(user.role)) return fail(403, "not_allowed");
  if (!b.uid) return fail(400, "missing_uid");
  if (b.uid === user.uid && b.active === false) return fail(400, "cannot_deactivate_self");
  if (b.password !== undefined && b.password.length < 6) return fail(400, "weak_password", { min: 6 });
  const tenant = user.tenant;
  const cur = await ctx.getStaff?.(tenant, b.uid);
  if (!cur || cur.deleted) return fail(404, "not_found");
  const role = b.role ?? cur.role;
  if (!ROLES.includes(role)) return fail(400, "bad_role");
  if (b.designation !== undefined && (typeof b.designation !== "string" || b.designation.trim().length > 40)) return fail(400, "bad_designation");
  if ((role === "superadmin" || cur.role === "superadmin") && user.role !== "superadmin") return fail(403, "not_allowed");
  const mirror = await ctx.getMirror(tenant);
  if (!mirror) return fail(403, "license_inactive");
  const active = b.active ?? cur.active;
  if (active && !cur.active) {
    const n = (await ctx.listStaff(tenant)).filter((s) => s.active && s.role !== "coach").length;
    if (n >= mirror.limits.staff) return fail(409, "staff_limit", { limit: mirror.limits.staff });
  }
  await ctx.writeStaff(tenant, b.uid, { role, active, ...(b.name ? { name: b.name } : {}), ...(b.designation !== undefined ? { designation: b.designation.trim() } : {}), updatedBy: user.uid, updatedAt: Date.now() });
  await ctx.setClaims(b.uid, active ? buildClaims({ tenantId: tenant, role, sub: mirror }) : {});
  await ctx.setDisabled?.(b.uid, !active);
  if (b.password) await ctx.setPassword?.(b.uid, b.password);
  return ok();
}

/** Superadmin deletes a turned-off login: the Auth user goes (email, Google sign-in and username free up),
 *  the staff doc stays as a tombstone so past records still show the name. */
export async function handleStaffDelete(ctx: ProductCtx, user: ProductUser, b: { uid?: string }): Promise<Result> {
  if (user.role !== "superadmin") return fail(403, "not_allowed");
  if (!b.uid) return fail(400, "missing_uid");
  if (b.uid === user.uid) return fail(400, "cannot_delete_self");
  const cur = await ctx.getStaff?.(user.tenant, b.uid);
  if (!cur || cur.deleted) return fail(404, "not_found");
  if (cur.role === "coach") return fail(400, "is_coach");
  if (cur.active) return fail(400, "still_active");
  await ctx.deleteUser!(b.uid);
  await ctx.writeStaff(user.tenant, b.uid, { role: cur.role, active: false, deleted: true, deletedBy: user.uid, deletedAt: Date.now() });
  return ok();
}

/** V1 → V2 migration: a V1 staff account (no claims yet) gets claims when its tenant has a license mirror. */
export async function handleClaimsRefresh(ctx: ProductCtx, uid: string, tenantFromBody: string | undefined): Promise<Result> {
  const tenant = (tenantFromBody ?? "").trim().toLowerCase();
  if (!tenant) return fail(400, "missing_tenant");
  const staff = await ctx.getStaff?.(tenant, uid); // proves membership: the doc id is the caller's own uid
  if (!staff || !staff.active) return fail(403, "not_staff");
  const mirror = await ctx.getMirror(tenant);
  if (!mirror) return fail(409, "tenant_not_activated");
  await ctx.setClaims(uid, buildClaims({ tenantId: tenant, role: staff.role, sub: mirror }));
  return ok();
}
