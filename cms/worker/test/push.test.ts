import { describe, expect, it, vi } from "vitest";
import type { LicenseMirror } from "@pm/shared";
import { handleCoachNotify, handleCoachPushToken } from "../src/routes/push";
import type { ProductCtx } from "../src/context";

const DAY = 86_400_000;
const mirror: LicenseMirror = { status: "active", packageName: "Basic", version: 1, limits: { staff: 4, courts: 4, devices: 2 }, modules: { core: { expiresAt: Date.now() + DAY }, coaches: { expiresAt: Date.now() + DAY } } };
const TOKEN = "ExponentPushToken[abcdefghijklmnop]";
const coach = { uid: "u1", tenant: "pkl", role: "coach" };

function ctx(over: Partial<ProductCtx> = {}): ProductCtx {
  return {
    productId: "pos", getMirror: vi.fn(async () => mirror), writeStaff: vi.fn(async () => {}),
    getStaff: vi.fn(async (_t: string, uid: string) => ({ uid, role: "coach", active: true, coachId: "c1", pushTokens: [TOKEN] })),
    getCoach: vi.fn(async () => ({ id: "c1", name: "Migs", active: true, uid: "u1", email: "" })),
    getCoachCopy: vi.fn(async () => ({ coachId: "c1", coachStatus: "pending", clientName: "Ana", date: "2026-12-05" })),
    writeCoachCopy: vi.fn(async () => {}), sendPush: vi.fn(async () => {}),
    ...over,
  } as unknown as ProductCtx;
}

describe("POST /coach/push-token", () => {
  it("saves a token, keeps the last 5, no duplicates", async () => {
    const old = [1, 2, 3, 4, 5].map((i) => `ExponentPushToken[old-token-${i}-xxxx]`);
    const c = ctx({ getStaff: vi.fn(async () => ({ uid: "u1", role: "coach", active: true, coachId: "c1", pushTokens: [...old, TOKEN] })) });
    expect((await handleCoachPushToken(c, coach, { token: TOKEN })).status).toBe(200);
    const saved = (c.writeStaff as ReturnType<typeof vi.fn>).mock.calls[0]![2].pushTokens as string[];
    expect(saved).toHaveLength(5);
    expect(saved.at(-1)).toBe(TOKEN);
    expect(saved.filter((t) => t === TOKEN)).toHaveLength(1);
  });
  it("rejects a bad token and a login without a coach profile", async () => {
    expect((await handleCoachPushToken(ctx(), coach, { token: "nope" })).status).toBe(400);
    expect((await handleCoachPushToken(ctx({ getStaff: vi.fn(async () => ({ uid: "u1", role: "cashier", active: true })) }), coach, { token: TOKEN })).status).toBe(403);
  });
});

describe("POST /coach/notify", () => {
  const b = { tenant: "pkl", group: "abc123def456" };
  it("sends once to the coach's phones and marks the request", async () => {
    const c = ctx();
    expect((await handleCoachNotify(c, b)).body).toEqual({ sent: 1 });
    expect(c.writeCoachCopy).toHaveBeenCalledWith("pkl", "abc123def456", { notifiedAt: expect.any(Number) });
    expect(c.sendPush).toHaveBeenCalledWith([expect.objectContaining({ to: TOKEN, title: "New coaching request", body: "Ana, Sat, Dec 5" })]);
  });
  it("sends nothing for an answered, already notified or missing request", async () => {
    for (const copy of [{ coachId: "c1", coachStatus: "accepted", clientName: "Ana", date: "2026-12-05" }, { coachId: "c1", coachStatus: "pending", clientName: "Ana", date: "2026-12-05", notifiedAt: 1 }, null]) {
      const c = ctx({ getCoachCopy: vi.fn(async () => copy) });
      expect((await handleCoachNotify(c, b)).body).toEqual({ sent: 0 });
      expect(c.sendPush).not.toHaveBeenCalled();
    }
  });
  it("sends nothing when the coach has no phone, or the coaches module is off; 400 on bad ids", async () => {
    const none = ctx({ getStaff: vi.fn(async () => ({ uid: "u1", role: "coach", active: true, coachId: "c1" })) });
    expect((await handleCoachNotify(none, b)).body).toEqual({ sent: 0 });
    const off = ctx({ getMirror: vi.fn(async () => ({ ...mirror, modules: { core: mirror.modules.core! } })) });
    expect((await handleCoachNotify(off, b)).body).toEqual({ sent: 0 });
    expect((await handleCoachNotify(ctx(), { tenant: "../x", group: "abc123def456" })).status).toBe(400);
  });
});
