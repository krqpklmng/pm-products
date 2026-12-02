import { buildClaims, coachLimit, coachLimitUsed, coachPerm, moduleState } from "@pm/shared";
import type { ProductCtx, ProductUser } from "../context";
import { fail, ok, type Result } from "./http";

/** Who may manage coach profiles and logins: Permissions › Coaches: Coach profiles = Edit (admins, owners by default). Never a coach login. */
async function mayManage(ctx: ProductCtx, user: ProductUser): Promise<boolean> {
  if (user.role === "coach") return false;
  return coachPerm(await ctx.getMatrix?.(user.tenant), user.role, "a_coach_prof") === "edit";
}
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const rate = (n: unknown) => (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 10_000_000 ? n : null);
const randomPassword = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, "0")).join("");

async function underLimit(ctx: ProductCtx, tenant: string): Promise<Result | null> {
  const mirror = await ctx.getMirror(tenant);
  if (!mirror || moduleState(mirror, "coaches", Date.now()) !== "active") return fail(403, "license_inactive");
  const limit = coachLimit(mirror.limits);
  if (coachLimitUsed(await ctx.listCoaches!(tenant)) >= limit) return fail(409, "coach_limit", { limit });
  return null;
}

interface CreateBody { name?: string; email?: string; clientRate?: number; payRate?: number; intro?: string; color?: string }
/** Adds a coach profile (no login yet, not bookable until hours are set). */
export async function handleCoachCreate(ctx: ProductCtx, user: ProductUser, b: CreateBody): Promise<Result> {
  if (!(await mayManage(ctx, user))) return fail(403, "not_allowed");
  const name = (b.name ?? "").trim();
  if (!name || name.length > 60) return fail(400, "bad_name");
  // old apps still send hourly rates; kept if valid, never required (the fee is on the coaching package)
  const clientRate = b.clientRate == null ? undefined : rate(b.clientRate), payRate = b.payRate == null ? undefined : rate(b.payRate);
  if (clientRate === null || payRate === null) return fail(400, "bad_rate");
  const blocked = await underLimit(ctx, user.tenant);
  if (blocked) return blocked;
  const coachId = ctx.newId!();
  await ctx.writeCoach!(user.tenant, coachId, { name, uid: null, email: "", active: true, bookable: false, ...(clientRate != null ? { clientRate } : {}), ...(payRate != null ? { payRate } : {}), intro: (b.intro ?? "").trim().slice(0, 140), color: b.color ?? "#15803d", createdBy: user.uid, createdAt: Date.now() });
  return ok({ coachId });
}

/** Creates the coach's own login (real email); the app then sends Firebase's set-password email. */
export async function handleCoachInvite(ctx: ProductCtx, user: ProductUser, b: { coachId?: string; email?: string }): Promise<Result> {
  if (!(await mayManage(ctx, user))) return fail(403, "not_allowed");
  const email = (b.email ?? "").trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 120) return fail(400, "bad_email");
  const coach = b.coachId ? await ctx.getCoach!(user.tenant, b.coachId) : null;
  if (!coach) return fail(404, "not_found");
  if (coach.uid) return fail(409, "already_linked");
  const mirror = await ctx.getMirror(user.tenant);
  if (!mirror) return fail(403, "license_inactive");
  let uid: string;
  try { uid = await ctx.createUser(email, randomPassword(), coach.name); } catch (e) {
    if (String((e as Error).message).includes("EMAIL_EXISTS")) return fail(409, "email_taken");
    throw e;
  }
  await ctx.writeStaff(user.tenant, uid, { role: "coach", active: true, name: coach.name, email, coachId: coach.id, createdBy: user.uid, createdAt: Date.now() });
  await ctx.setClaims(uid, buildClaims({ tenantId: user.tenant, role: "coach", sub: mirror }));
  await ctx.writeCoach!(user.tenant, coach.id, { uid, email, updatedAt: Date.now() });
  return ok({ uid });
}

/** Links a coach profile to an existing staff login (an owner or admin who also coaches). */
export async function handleCoachLink(ctx: ProductCtx, user: ProductUser, b: { coachId?: string; uid?: string }): Promise<Result> {
  if (!(await mayManage(ctx, user))) return fail(403, "not_allowed");
  const coach = b.coachId ? await ctx.getCoach!(user.tenant, b.coachId) : null;
  const staff = b.uid ? await ctx.getStaff?.(user.tenant, b.uid) : null;
  if (!coach || !staff) return fail(404, "not_found");
  if (coach.uid) return fail(409, "already_linked");
  await ctx.writeStaff(user.tenant, staff.uid, { role: staff.role, active: staff.active, coachId: coach.id, updatedBy: user.uid, updatedAt: Date.now() });
  await ctx.writeCoach!(user.tenant, coach.id, { uid: staff.uid, updatedAt: Date.now() });
  return ok();
}

/** Turns a coach on or off. Off also hides them from booking and turns off a role-coach login. */
export async function handleCoachUpdate(ctx: ProductCtx, user: ProductUser, b: { coachId?: string; active?: boolean }): Promise<Result> {
  if (!(await mayManage(ctx, user))) return fail(403, "not_allowed");
  const coach = b.coachId ? await ctx.getCoach!(user.tenant, b.coachId) : null;
  if (!coach) return fail(404, "not_found");
  if (typeof b.active !== "boolean") return fail(400, "missing_active");
  if (b.active && !coach.active) { const blocked = await underLimit(ctx, user.tenant); if (blocked) return blocked; }
  await ctx.writeCoach!(user.tenant, coach.id, { active: b.active, ...(b.active ? {} : { bookable: false }), updatedAt: Date.now() });
  if (coach.uid) {
    const s = await ctx.getStaff?.(user.tenant, coach.uid);
    if (s?.role === "coach") {
      await ctx.writeStaff(user.tenant, coach.uid, { role: "coach", active: b.active, updatedBy: user.uid, updatedAt: Date.now() });
      const mirror = b.active ? await ctx.getMirror(user.tenant) : null;
      await ctx.setClaims(coach.uid, b.active && mirror ? buildClaims({ tenantId: user.tenant, role: "coach", sub: mirror }) : {});
      await ctx.setDisabled?.(coach.uid, !b.active);
    }
  }
  return ok();
}
