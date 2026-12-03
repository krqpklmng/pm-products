import { describe, expect, it, vi } from "vitest";
import type { LicenseMirror } from "@pm/shared";
import { handleStaffCreate } from "../src/routes/staff";
import { handleSessionClaim } from "../src/routes/sessions";
import type { ProductUser, ProductCtx } from "../src/context";

const DAY = 86_400_000;
const mirror: LicenseMirror = { status: "active", packageName: "Basic", version: 2, limits: { staff: 2, courts: 4, devices: 2 },
  modules: { core: { expiresAt: Date.now() + 30 * DAY } } };
const owner: ProductUser = { uid: "o1", tenant: "pkl", role: "owner" };

function ctx(over: Partial<ProductCtx> = {}): ProductCtx {
  return {
    productId: "pos",
    getMirror: vi.fn(async () => mirror),
    listStaff: vi.fn(async () => [{ uid: "a", role: "owner", active: true }]),
    createUser: vi.fn(async () => "newUid"),
    setClaims: vi.fn(async () => {}),
    writeStaff: vi.fn(async () => {}),
    listSessions: vi.fn(async () => ({})),
    putSession: vi.fn(async () => {}),
    deleteSession: vi.fn(async () => {}),
    mintDeviceToken: vi.fn(async () => "custom-token"),
    ...over,
  };
}

describe("POST /staff/create", () => {
  it("uses the token's tenant, never the body's", async () => {
    const c = ctx();
    const r = await handleStaffCreate(c, owner, { tenant: "other", username: "Juan", password: "secret12", role: "cashier", name: "Juan" });
    expect(r.status).toBe(200);
    expect(c.createUser).toHaveBeenCalledWith("juan@pkl.pos", "secret12", "Juan");
    expect(c.writeStaff).toHaveBeenCalledWith("pkl", "newUid", expect.objectContaining({ role: "cashier", active: true, username: "juan" }));
    expect(c.setClaims).toHaveBeenCalledWith("newUid", expect.objectContaining({ t: "pkl", r: "cashier", lv: 2 }));
  });
  it("409 staff_limit when active staff reached the limit", async () => {
    const c = ctx({ listStaff: vi.fn(async () => [{ uid: "a", role: "owner", active: true }, { uid: "b", role: "cashier", active: true }, { uid: "c", role: "cashier", active: false }]) });
    const r = await handleStaffCreate(c, owner, { username: "x", password: "secret12", role: "cashier", name: "X" });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ error: "staff_limit", limit: 2 });
  });
  it("403 for cashiers; 400 for weak password", async () => {
    expect((await handleStaffCreate(ctx(), { ...owner, role: "cashier" }, { username: "x", password: "secret12", role: "cashier", name: "X" })).status).toBe(403);
    expect((await handleStaffCreate(ctx(), owner, { username: "x", password: "123", role: "cashier", name: "X" })).status).toBe(400);
  });
  it("owner cannot create a superadmin", async () => {
    expect((await handleStaffCreate(ctx(), owner, { username: "x", password: "secret12", role: "superadmin", name: "X" })).status).toBe(403);
  });
});

describe("POST /sessions/claim", () => {
  it("grants a slot and returns a licensing custom token", async () => {
    const c = ctx();
    const r = await handleSessionClaim(c, owner, { deviceId: "dev-1", deviceLabel: "Front desk iPad" });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ token: "custom-token" });
    expect(c.putSession).toHaveBeenCalledWith("pkl", "dev-1", expect.objectContaining({ uid: "o1", deviceLabel: "Front desk iPad" }));
  });
  it("409 device_limit with the devices in use when full", async () => {
    const c = ctx({ listSessions: vi.fn(async () => ({ d1: { uid: "x", deviceLabel: "Bar", startedAt: 1 }, d2: { uid: "y", deviceLabel: "Desk", startedAt: 2 } })) });
    const r = await handleSessionClaim(c, owner, { deviceId: "dev-3", deviceLabel: "Phone" });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ error: "device_limit", limit: 2, devices: [{ deviceId: "d1", deviceLabel: "Bar" }, { deviceId: "d2", deviceLabel: "Desk" }] });
  });
  it("re-claiming an existing slot is allowed when full", async () => {
    const c = ctx({ listSessions: vi.fn(async () => ({ d1: { uid: "x", deviceLabel: "Bar", startedAt: 1 }, d2: { uid: "y", deviceLabel: "Desk", startedAt: 2 } })) });
    expect((await handleSessionClaim(c, owner, { deviceId: "d2", deviceLabel: "Desk" })).status).toBe(200);
  });
});

import { handleOwnerClaim } from "../src/routes/owner";
describe("POST /owner/claim", () => {
  it("sets pa:true only with the right setup key", async () => {
    const setClaims = vi.fn(async () => {});
    expect((await handleOwnerClaim({ setupKey: "right-key-123456" }, { uid: "u1", email: "me@x.com" }, "right-key-123456", setClaims)).status).toBe(200);
    expect(setClaims).toHaveBeenCalledWith("u1", { pa: true });
    expect((await handleOwnerClaim({ setupKey: "wrong" }, { uid: "u1" }, "right-key-123456", setClaims)).status).toBe(403);
    expect((await handleOwnerClaim({ setupKey: "x" }, { uid: "u1" }, undefined, setClaims)).status).toBe(403);
  });
});

import { handleLicenseApply } from "../src/routes/license";
describe("POST /license/apply", () => {
  it("updates every staff login BEFORE publishing the mirror (apps refresh when they see the mirror)", async () => {
    const order: string[] = [];
    const sub = { productId: "pos", packageId: "b", packageName: "Basic", status: "active", version: 5, limits: { staff: 5, courts: 4, devices: 2 }, modules: { core: { source: "package", startsAt: 0, expiresAt: Date.now() + DAY } } };
    const lic = { get: vi.fn(async (p: string) => (p.includes("subscriptions") ? sub : { slug: "pkl", status: "active", name: "PKL" })) };
    const c = ctx({
      listStaff: vi.fn(async () => [{ uid: "a", role: "owner", active: true }, { uid: "b", role: "cashier", active: false }]),
      setClaims: vi.fn(async (uid: string) => { order.push(`claims:${uid}`); }),
      writeMirror: vi.fn(async () => { order.push("mirror"); }),
    });
    const r = await handleLicenseApply(lic as never, c, { clientId: "pkl" });
    expect(r.status).toBe(200);
    expect(order).toEqual(["claims:a", "claims:b", "mirror"]);
    expect(c.setClaims).toHaveBeenCalledWith("b", {});
  });
});

import { handleStaffUpdate } from "../src/routes/staff";
describe("POST /staff/update password reset", () => {
  it("owner can set a new password (min 6); claims untouched when role/active unchanged", async () => {
    const setPassword = vi.fn(async () => {});
    const c = ctx({ getStaff: vi.fn(async () => ({ uid: "u2", role: "cashier", active: true })), setPassword, setDisabled: vi.fn(async () => {}) });
    expect((await handleStaffUpdate(c, owner, { uid: "u2", password: "123" })).status).toBe(400);
    const r = await handleStaffUpdate(c, owner, { uid: "u2", password: "newpass1" });
    expect(r.status).toBe(200);
    expect(setPassword).toHaveBeenCalledWith("u2", "newpass1");
  });
});

describe("staff designation", () => {
  const upd = () => ctx({ getStaff: vi.fn(async () => ({ uid: "u2", role: "cashier", active: true })), setDisabled: vi.fn(async () => {}) });
  const written = (c: ProductCtx) => (c.writeStaff as ReturnType<typeof vi.fn>).mock.calls[0]![2];
  it("update trims it", async () => {
    const c = upd();
    expect((await handleStaffUpdate(c, owner, { uid: "u2", designation: "  Front desk  " })).status).toBe(200);
    expect(written(c).designation).toBe("Front desk");
  });
  it("update with empty string clears it", async () => {
    const c = upd();
    await handleStaffUpdate(c, owner, { uid: "u2", designation: "" });
    expect(written(c).designation).toBe("");
  });
  it("update rejects 41 chars and non-strings", async () => {
    for (const designation of ["x".repeat(41), 5 as unknown as string]) {
      const r = await handleStaffUpdate(upd(), owner, { uid: "u2", designation });
      expect(r.status).toBe(400);
      expect(r.body).toMatchObject({ error: "bad_designation" });
    }
  });
  it("update without it writes no designation key", async () => {
    const c = upd();
    await handleStaffUpdate(c, owner, { uid: "u2", name: "Z" });
    expect("designation" in written(c)).toBe(false);
  });
  it("create stores it trimmed and validates", async () => {
    const c = ctx();
    await handleStaffCreate(c, owner, { username: "x", password: "secret12", role: "cashier", name: "X", designation: " Coach " });
    expect(written(c).designation).toBe("Coach");
    const r = await handleStaffCreate(ctx(), owner, { username: "x", password: "secret12", role: "cashier", name: "X", designation: "y".repeat(41) });
    expect(r.body).toMatchObject({ error: "bad_designation" });
  });
});
