import { buildClaims, toMirror, type Client, type Subscription } from "@pm/shared";
import type { ProductCtx } from "../context";
import type { Firestore } from "../google/firestore";
import { fail, ok, USERNAME, type Result } from "./http";

/** Pushes a client's subscription into the product project: mirror doc + claims for every staff user. */
export async function handleLicenseApply(lic: Firestore, ctx: ProductCtx, b: { clientId?: string }): Promise<Result> {
  if (!b.clientId) return fail(400, "missing_client");
  const client = await lic.get<Client>(`clients/${b.clientId}`);
  if (!client) return fail(404, "client_not_found");
  const sub = await lic.get<Subscription>(`clients/${b.clientId}/subscriptions/${ctx.productId}`);
  if (!sub) return fail(404, "subscription_not_found");
  const effective: Subscription = client.status === "suspended" ? { ...sub, status: "suspended" } : sub;
  const mirror = toMirror(effective);
  // Claims first, mirror last: apps refresh their token when they see a newer mirror, so the claims must already be there.
  const staff = await ctx.listStaff(client.slug);
  let updated = 0;
  for (const s of staff) {
    if (s.deleted) continue; // its Auth user is gone; setting claims would fail
    await ctx.setClaims(s.uid, s.active ? buildClaims({ tenantId: client.slug, role: s.role, sub: mirror }) : {});
    updated++;
  }
  await ctx.writeMirror!(client.slug, mirror);
  return ok({ tenant: client.slug, version: mirror.version, staffUpdated: updated });
}

/** Creates the first login (tenant superadmin) for a new client and seeds basic settings. */
export async function handleTenantBootstrap(lic: Firestore, ctx: ProductCtx, b: { clientId?: string; username?: string; password?: string; name?: string }): Promise<Result> {
  const applied = await handleLicenseApply(lic, ctx, b);
  if (applied.status !== 200) return applied;
  const tenant = (applied.body as { tenant: string }).tenant;
  const username = (b.username ?? "").trim().toLowerCase();
  if (!USERNAME.test(username)) return fail(400, "bad_username");
  if (!b.password || b.password.length < 6) return fail(400, "weak_password", { min: 6 });
  const client = await lic.get<Client>(`clients/${b.clientId}`);
  await ctx.seed?.(tenant, client?.name ?? tenant);
  let uid: string;
  try {
    uid = await ctx.createUser(`${username}@${tenant}.pos`, b.password, b.name ?? username);
  } catch (e) {
    if (String((e as Error).message).includes("EMAIL_EXISTS")) return fail(409, "username_taken");
    throw e;
  }
  await ctx.writeStaff(tenant, uid, { role: "superadmin", active: true, name: b.name ?? username, username, createdAt: Date.now() });
  const mirror = await ctx.getMirror(tenant);
  await ctx.setClaims(uid, buildClaims({ tenantId: tenant, role: "superadmin", sub: mirror! }));
  return ok({ tenant, uid, login: `${username} at venue ${tenant}` });
}
