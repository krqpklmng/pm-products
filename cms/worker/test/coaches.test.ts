import { describe, expect, it, vi } from "vitest";
import type { LicenseMirror } from "@pm/shared";
import { handleCoachCreate, handleCoachInvite, handleCoachLink, handleCoachUpdate } from "../src/routes/coaches";
import { handleStaffCreate } from "../src/routes/staff";
import type { ProductCtx, ProductUser } from "../src/context";

const DAY = 86_400_000;
const mirror = (lim: Partial<LicenseMirror["limits"]> = {}): LicenseMirror => ({ status: "active", packageName: "Basic", version: 2, limits: { staff: 4, courts: 4, devices: 2, ...lim }, modules: { core: { expiresAt: Date.now() + 30 * DAY }, coaches: { expiresAt: Date.now() + 30 * DAY } } });
const owner: ProductUser = { uid: "o1", tenant: "pkl", role: "owner" };
const C = (n: number, active = true) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, name: `C${i}`, active, uid: null, email: "" }));

function ctx(over: Partial<ProductCtx> = {}): ProductCtx {
  return {
    productId: "pos", getMirror: vi.fn(async () => mirror()), listStaff: vi.fn(async () => []), createUser: vi.fn(async () => "newUid"),
    setClaims: vi.fn(async () => {}), writeStaff: vi.fn(async () => {}), listSessions: vi.fn(async () => ({})), putSession: vi.fn(async () => {}),
    deleteSession: vi.fn(async () => {}), mintDeviceToken: vi.fn(async () => "t"), setDisabled: vi.fn(async () => {}),
    getStaff: vi.fn(async (_t: string, uid: string) => ({ uid, role: "owner", active: true, name: "Owner" })),
    listCoaches: vi.fn(async () => C(2)), getCoach: vi.fn(async (_t: string, id: string) => ({ id, name: "Coach Migs", active: true, uid: null, email: "" })),
    writeCoach: vi.fn(async () => {}), newId: () => "newCoach",
    ...over,
  };
}
const body = { name: "Coach Migs", clientRate: 100000, payRate: 70000 };

describe("POST /coach/create", () => {
  it("creates a profile under the limit (default 3)", async () => {
    const c = ctx();
    const r = await handleCoachCreate(c, owner, body);
    expect(r).toEqual({ status: 200, body: { coachId: "newCoach" } });
    expect(c.writeCoach).toHaveBeenCalledWith("pkl", "newCoach", expect.objectContaining({ name: "Coach Migs", uid: null, active: true, bookable: false, clientRate: 100000, payRate: 70000 }));
  });
  it("409 coach_limit at 3 active when the license has no coaches value", async () => {
    const r = await handleCoachCreate(ctx({ listCoaches: vi.fn(async () => [...C(3), ...C(2, false)]) }), owner, body);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ error: "coach_limit", limit: 3 });
  });
  it("uses limits.coaches when set", async () => {
    expect((await handleCoachCreate(ctx({ getMirror: vi.fn(async () => mirror({ coaches: 10 })), listCoaches: vi.fn(async () => C(3)) }), owner, body)).status).toBe(200);
  });
  it("403 for cashiers; admin may", async () => {
    expect((await handleCoachCreate(ctx(), { ...owner, role: "cashier" }, body)).status).toBe(403);
    expect((await handleCoachCreate(ctx(), { ...owner, role: "admin" }, body)).status).toBe(200);
  });
  it("follows Permissions: a cashier given Coach profiles: Edit may; an admin lowered to View may not; a coach never", async () => {
    expect((await handleCoachCreate(ctx({ getMatrix: vi.fn(async () => ({ cashier: { a_coach_prof: "edit" as const } })) }), { ...owner, role: "cashier" }, body)).status).toBe(200);
    expect((await handleCoachCreate(ctx({ getMatrix: vi.fn(async () => ({ admin: { a_coach_prof: "view" as const } })) }), { ...owner, role: "admin" }, body)).status).toBe(403);
    expect((await handleCoachCreate(ctx({ getMatrix: vi.fn(async () => ({ coach: { a_coach_prof: "edit" as const } })) }), { ...owner, role: "coach" }, body)).status).toBe(403);
  });
  it("creates without rates (the fee is on the coaching package)", async () => {
    const c = ctx();
    expect((await handleCoachCreate(c, owner, { name: "Coach Lark" })).status).toBe(200);
    const data = (c.writeCoach as ReturnType<typeof vi.fn>).mock.calls[0]![2] as Record<string, unknown>;
    expect("clientRate" in data || "payRate" in data).toBe(false);
  });
  it("400 for bad rates", async () => {
    expect((await handleCoachCreate(ctx(), owner, { ...body, payRate: -1 })).status).toBe(400);
    expect((await handleCoachCreate(ctx(), owner, { ...body, name: " " })).status).toBe(400);
  });
});

describe("POST /coach/invite", () => {
  it("creates a coach login with the real email and links it", async () => {
    const c = ctx();
    const r = await handleCoachInvite(c, owner, { coachId: "m", email: " Migs@Gmail.com " });
    expect(r).toEqual({ status: 200, body: { uid: "newUid" } });
    expect(c.createUser).toHaveBeenCalledWith("migs@gmail.com", expect.stringMatching(/^.{24,}$/), "Coach Migs");
    expect(c.setClaims).toHaveBeenCalledWith("newUid", expect.objectContaining({ t: "pkl", r: "coach" }));
    expect(c.writeStaff).toHaveBeenCalledWith("pkl", "newUid", expect.objectContaining({ role: "coach", active: true, name: "Coach Migs", email: "migs@gmail.com", coachId: "m" }));
    expect(c.writeCoach).toHaveBeenCalledWith("pkl", "m", expect.objectContaining({ uid: "newUid", email: "migs@gmail.com" }));
  });
  it("409 email_taken", async () => {
    const r = await handleCoachInvite(ctx({ createUser: vi.fn(async () => { throw new Error("EMAIL_EXISTS"); }) }), owner, { coachId: "m", email: "a@b.co" });
    expect(r.status).toBe(409); expect(r.body).toMatchObject({ error: "email_taken" });
  });
  it("400 bad_email; 409 already_linked; 404 unknown coach", async () => {
    expect((await handleCoachInvite(ctx(), owner, { coachId: "m", email: "nope" })).body).toMatchObject({ error: "bad_email" });
    expect((await handleCoachInvite(ctx({ getCoach: vi.fn(async () => ({ id: "m", name: "M", active: true, uid: "x", email: "" })) }), owner, { coachId: "m", email: "a@b.co" })).body).toMatchObject({ error: "already_linked" });
    expect((await handleCoachInvite(ctx({ getCoach: vi.fn(async () => null) }), owner, { coachId: "m", email: "a@b.co" })).status).toBe(404);
  });
});

describe("POST /coach/link", () => {
  it("links an existing staff login without touching claims", async () => {
    const c = ctx();
    expect((await handleCoachLink(c, owner, { coachId: "m", uid: "o1" })).status).toBe(200);
    expect(c.writeStaff).toHaveBeenCalledWith("pkl", "o1", expect.objectContaining({ coachId: "m" }));
    expect(c.writeCoach).toHaveBeenCalledWith("pkl", "m", expect.objectContaining({ uid: "o1" }));
    expect(c.setClaims).not.toHaveBeenCalled();
  });
});

describe("POST /coach/update", () => {
  it("turning on checks the limit", async () => {
    const c = ctx({ listCoaches: vi.fn(async () => C(3)), getCoach: vi.fn(async () => ({ id: "m", name: "M", active: false, uid: null, email: "" })) });
    expect((await handleCoachUpdate(c, owner, { coachId: "m", active: true })).body).toMatchObject({ error: "coach_limit" });
  });
  it("turning off disables a coach-role login and clears its claims", async () => {
    const c = ctx({ getCoach: vi.fn(async () => ({ id: "m", name: "M", active: true, uid: "u9", email: "" })), getStaff: vi.fn(async () => ({ uid: "u9", role: "coach", active: true })) });
    expect((await handleCoachUpdate(c, owner, { coachId: "m", active: false })).status).toBe(200);
    expect(c.writeCoach).toHaveBeenCalledWith("pkl", "m", expect.objectContaining({ active: false, bookable: false }));
    expect(c.setDisabled).toHaveBeenCalledWith("u9", true);
    expect(c.setClaims).toHaveBeenCalledWith("u9", {});
  });
  it("turning off an owner who coaches leaves their login alone", async () => {
    const c = ctx({ getCoach: vi.fn(async () => ({ id: "m", name: "M", active: true, uid: "o1", email: "" })) });
    expect((await handleCoachUpdate(c, owner, { coachId: "m", active: false })).status).toBe(200);
    expect(c.setDisabled).not.toHaveBeenCalled();
  });
});

describe("staff limit ignores coach logins", () => {
  it("5 active staff of which 2 are coaches fits a limit of 4", async () => {
    const staff = [{ uid: "a", role: "owner", active: true }, { uid: "b", role: "cashier", active: true }, { uid: "c", role: "cashier", active: true }, { uid: "d", role: "coach", active: true }, { uid: "e", role: "coach", active: true }];
    expect((await handleStaffCreate(ctx({ listStaff: vi.fn(async () => staff) }), owner, { username: "x", password: "secret12", role: "cashier", name: "X" })).status).toBe(200);
  });
});
