import { moduleState } from "@pm/shared";
import type { ProductCtx, ProductUser } from "../context";
import { fail, ok, type Result } from "./http";

const TOKEN = /^Expo(nent)?PushToken\[[\w-]{10,60}\]$/;
const MAX_TOKENS = 5; // phones per coach

/** A coach's phone registers its Expo push token (kept on its staff doc, newest last, at most 5). */
export async function handleCoachPushToken(ctx: ProductCtx, user: ProductUser, b: { token?: string }): Promise<Result> {
  if (!b.token || !TOKEN.test(b.token)) return fail(400, "bad_token");
  const staff = await ctx.getStaff?.(user.tenant, user.uid);
  if (!staff?.coachId) return fail(403, "not_coach");
  const tokens = [...(staff.pushTokens ?? []).filter((t) => t !== b.token), b.token].slice(-MAX_TOKENS);
  await ctx.writeStaff(user.tenant, user.uid, { role: staff.role, active: staff.active, pushTokens: tokens });
  return ok();
}

/**
 * Tells a coach their request is waiting. Called by the public booking page right after it saves a pending request, so it has no sign-in:
 * it only acts on a real pending request, once (notifiedAt), and sends nothing the caller chose.
 */
export async function handleCoachNotify(ctx: ProductCtx, b: { tenant?: string; group?: string }): Promise<Result> {
  if (!/^[a-z0-9][a-z0-9-]{1,30}$/.test(b.tenant ?? "") || !/^[\w-]{4,40}$/.test(b.group ?? "")) return fail(400, "bad_request");
  const [tenant, group] = [b.tenant!, b.group!];
  const copy = await ctx.getCoachCopy?.(tenant, group);
  if (!copy || copy.coachStatus !== "pending" || copy.notifiedAt) return ok({ sent: 0 });
  const mirror = await ctx.getMirror(tenant);
  if (!mirror || moduleState(mirror, "coaches", Date.now()) !== "active") return ok({ sent: 0 });
  const coach = await ctx.getCoach?.(tenant, copy.coachId);
  const staff = coach?.uid ? await ctx.getStaff?.(tenant, coach.uid) : null;
  const tokens = staff?.active ? staff.pushTokens ?? [] : [];
  if (!tokens.length) return ok({ sent: 0 });
  await ctx.writeCoachCopy?.(tenant, group, { notifiedAt: Date.now() }); // first, so a retry can never send twice
  const day = new Date(`${copy.date}T00:00`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" });
  await ctx.sendPush?.(tokens.map((to) => ({ to, title: "New coaching request", body: `${copy.clientName}, ${day}`, data: { screen: "requests" }, channelId: "requests", sound: "default" })));
  return ok({ sent: tokens.length });
}
