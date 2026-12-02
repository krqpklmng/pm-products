import { describe, expect, it, vi } from "vitest";
import type { LicenseMirror } from "@pm/shared";
import { handleStaffDelete, handleStaffUpdate } from "../src/routes/staff";
import { handleLicenseApply } from "../src/routes/license";
import type { ProductCtx, ProductUser, StaffDoc } from "../src/context";

const DAY = 86_400_000;
const mirror: LicenseMirror = { status: "active", packageName: "Basic", version: 2, limits: { staff: 2, courts: 4, devices: 2 },
  modules: { core: { expiresAt: Date.now() + 30 * DAY } } };
const sup: ProductUser = { uid: "s1", tenant: "pkl", role: "superadmin" };
const off: StaffDoc = { uid: "u2", role: "cashier", active: false, name: "Juan", username: "juan" };

function ctx(doc: StaffDoc | null = off, over: Partial<ProductCtx> = {}): ProductCtx {
  return {
    productId: "pos",
    getMirror: vi.fn(async () => mirror),
    listStaff: vi.fn(async () => []),
    createUser: vi.fn(async () => "x"),
    setClaims: vi.fn(async () => {}),
    writeStaff: vi.fn(async () => {}),
    listSessions: vi.fn(async () => ({})),
    putSession: vi.fn(async () => {}),
    deleteSession: vi.fn(async () => {}),
    mintDeviceToken: vi.fn(async () => "t"),
    getStaff: vi.fn(async () => doc),
    deleteUser: vi.fn(async () => {}),
    setDisabled: vi.fn(async () => {}),
    ...over,
  };
}

describe("POST /staff/delete", () => {
  it("deletes the sign-in and leaves a tombstone with the name", async () => {
    const c = ctx();
    const r = await handleStaffDelete(c, sup, { uid: "u2" });
    expect(r.status).toBe(200);
    expect(c.deleteUser).toHaveBeenCalledWith("u2");
    expect(c.writeStaff).toHaveBeenCalledWith("pkl", "u2", { role: "cashier", active: false, deleted: true, deletedBy: "s1", deletedAt: expect.any(Number) });
  });
  it("403 for an owner", async () => {
    const c = ctx();
    expect((await handleStaffDelete(c, { ...sup, role: "owner" }, { uid: "u2" })).body).toMatchObject({ error: "not_allowed" });
    expect(c.deleteUser).not.toHaveBeenCalled();
  });
  it("400 cannot_delete_self", async () => {
    expect((await handleStaffDelete(ctx({ ...off, uid: "s1" }), sup, { uid: "s1" })).body).toMatchObject({ error: "cannot_delete_self" });
  });
  it("400 still_active for an active login", async () => {
    const c = ctx({ ...off, active: true });
    expect((await handleStaffDelete(c, sup, { uid: "u2" })).body).toMatchObject({ error: "still_active" });
    expect(c.deleteUser).not.toHaveBeenCalled();
  });
  it("400 is_coach for a coach login", async () => {
    expect((await handleStaffDelete(ctx({ ...off, role: "coach" }), sup, { uid: "u2" })).body).toMatchObject({ error: "is_coach" });
  });
  it("404 when missing or already deleted", async () => {
    expect((await handleStaffDelete(ctx(null), sup, { uid: "u2" })).status).toBe(404);
    expect((await handleStaffDelete(ctx({ ...off, deleted: true }), sup, { uid: "u2" })).status).toBe(404);
    expect((await handleStaffDelete(ctx(), sup, {})).status).toBe(400);
  });
});

describe("POST /staff/update on a deleted login", () => {
  it("404 and never turns it back on", async () => {
    const c = ctx({ ...off, deleted: true });
    const r = await handleStaffUpdate(c, sup, { uid: "u2", active: true });
    expect(r.status).toBe(404);
    expect(c.writeStaff).not.toHaveBeenCalled();
    expect(c.setClaims).not.toHaveBeenCalled();
  });
});

describe("license apply with a deleted login", () => {
  it("skips the deleted login and still applies", async () => {
    const staff: StaffDoc[] = [{ uid: "a", role: "owner", active: true }, { ...off, deleted: true }];
    const c = ctx(null, { listStaff: vi.fn(async () => staff), writeMirror: vi.fn(async () => {}) });
    const sub = { productId: "pos", status: "active", packageName: "Basic", version: 2, limits: { staff: 2, courts: 4, devices: 2 }, modules: { core: { expiresAt: Date.now() + DAY } } };
    const lic = { get: vi.fn(async (path: string) => (path.includes("subscriptions") ? sub : { slug: "pkl", status: "active", name: "PKL" })) };
    const r = await handleLicenseApply(lic as never, c, { clientId: "c1" });
    expect(r.status).toBe(200);
    expect(c.setClaims).toHaveBeenCalledTimes(1);
    expect(c.setClaims).not.toHaveBeenCalledWith("u2", expect.anything());
    expect(r.body).toMatchObject({ staffUpdated: 1 });
  });
});
