import type { ProductCtx, ProductUser } from "../context";
import { fail, ok, type Result } from "./http";

const DEVICE = /^[A-Za-z0-9_-]{2,64}$/;

/** Takes one of the tenant's simultaneous-device slots and returns a pm-licensing custom token for RTDB presence. */
export async function handleSessionClaim(ctx: ProductCtx, user: ProductUser, b: { deviceId?: string; deviceLabel?: string }): Promise<Result> {
  const deviceId = b.deviceId ?? "";
  if (!DEVICE.test(deviceId)) return fail(400, "bad_device");
  const mirror = await ctx.getMirror(user.tenant);
  if (!mirror) return fail(403, "license_inactive");
  const sessions = await ctx.listSessions(user.tenant);
  const limit = mirror.limits.devices;
  if (!(deviceId in sessions) && Object.keys(sessions).length >= limit) {
    const devices = Object.entries(sessions)
      .map(([id, s]) => ({ deviceId: id, deviceLabel: s.deviceLabel, userName: s.userName ?? null, startedAt: s.startedAt }))
      .sort((a, b2) => a.startedAt - b2.startedAt);
    return fail(409, "device_limit", { limit, devices });
  }
  await ctx.putSession(user.tenant, deviceId, { uid: user.uid, userName: user.name ?? "", deviceLabel: (b.deviceLabel ?? "Device").slice(0, 60), startedAt: Date.now() });
  return ok({ token: await ctx.mintDeviceToken(user.tenant, deviceId) });
}

/** Signs a device out (own device, or any device for managers). */
export async function handleSessionRelease(ctx: ProductCtx, user: ProductUser, b: { deviceId?: string; own?: boolean }): Promise<Result> {
  const deviceId = b.deviceId ?? "";
  if (!DEVICE.test(deviceId)) return fail(400, "bad_device");
  const sessions = await ctx.listSessions(user.tenant);
  const node = sessions[deviceId];
  if (!node) return ok();
  const manager = ["admin", "owner", "superadmin"].includes(user.role);
  if (node.uid !== user.uid && !manager) return fail(403, "not_allowed");
  await ctx.deleteSession(user.tenant, deviceId);
  return ok();
}
