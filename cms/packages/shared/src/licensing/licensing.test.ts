import { describe, expect, it } from "vitest";
import {
  addModule, assignPackage, buildClaims, ClaimsTooLargeError, expiringSoon, moduleState, removeModule, renew, toMirror,
} from "./index";
import type { Package, Subscription } from "./types";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 10, 1);
const basic: Package = {
  id: "pos-basic", productId: "pos", name: "POS Basic", active: true,
  modules: ["core", "accounts"], limits: { staff: 5, courts: 4, devices: 2 }, defaultTermDays: 30,
};

describe("assignPackage", () => {
  it("copies modules and limits with the term", () => {
    const s = assignPackage(null, basic, T0);
    expect(Object.keys(s.modules).sort()).toEqual(["accounts", "core"]);
    expect(s.modules.core).toMatchObject({ source: "package", startsAt: T0, expiresAt: T0 + 30 * DAY });
    expect(s.limits).toEqual({ staff: 5, courts: 4, devices: 2 });
    expect(s.packageName).toBe("POS Basic");
    expect(s.version).toBe(1);
  });
  it("is a snapshot: later package edits do not leak", () => {
    const pkg = structuredClone(basic);
    const s = assignPackage(null, pkg, T0);
    pkg.modules.push("inventory");
    pkg.limits.staff = 99;
    expect(s.modules.inventory).toBeUndefined();
    expect(s.limits.staff).toBe(5);
  });
  it("keeps free/addon modules and replaces package ones", () => {
    let s = assignPackage(null, basic, T0);
    s = addModule(s, "inventory", { source: "free", startsAt: T0, expiresAt: T0 + 60 * DAY, note: "promo" });
    const pro: Package = { ...basic, id: "pos-pro", name: "POS Pro", modules: ["core", "openPlay"] };
    const s2 = assignPackage(s, pro, T0 + DAY);
    expect(Object.keys(s2.modules).sort()).toEqual(["core", "inventory", "openPlay"]);
    expect(s2.modules.inventory?.source).toBe("free");
    expect(s2.version).toBe(s.version + 1);
  });
});

describe("module state", () => {
  const s = assignPackage(null, basic, T0);
  it("active before expiry, readonly at and after expiry, absent when missing", () => {
    expect(moduleState(s, "core", T0 + DAY)).toBe("active");
    expect(moduleState(s, "core", T0 + 30 * DAY)).toBe("readonly");
    expect(moduleState(s, "inventory", T0)).toBe("absent");
  });
  it("suspended makes everything readonly", () => {
    expect(moduleState({ ...s, status: "suspended" }, "core", T0 + DAY)).toBe("readonly");
  });
  it("renew and remove", () => {
    const r = renew(s, ["core"], T0 + 90 * DAY);
    expect(r.modules.core?.expiresAt).toBe(T0 + 90 * DAY);
    expect(r.modules.accounts?.expiresAt).toBe(T0 + 30 * DAY);
    expect(removeModule(r, "accounts").modules.accounts).toBeUndefined();
  });
  it("expiringSoon lists modules within N days, soonest first", () => {
    const x = addModule(s, "inventory", { source: "addon", startsAt: T0, expiresAt: T0 + 5 * DAY });
    expect(expiringSoon(x, T0, 7).map((e) => e.moduleId)).toEqual(["inventory"]);
  });
});

describe("claims and mirror", () => {
  const s = assignPackage(null, basic, T0);
  it("converts to seconds and carries courts limit", () => {
    const c = buildClaims({ tenantId: "pkl", role: "cashier", sub: s });
    expect(c).toEqual({ t: "pkl", r: "cashier", lv: 1, m: { core: (T0 + 30 * DAY) / 1000, accounts: (T0 + 30 * DAY) / 1000 }, lim: { courts: 4 } });
  });
  it("suspended claims have every module expired", () => {
    const c = buildClaims({ tenantId: "pkl", role: "cashier", sub: { ...s, status: "suspended" } });
    expect(Object.values(c.m)).toEqual([0, 0]);
  });
  it("throws when claims exceed 1000 bytes", () => {
    let big: Subscription = s;
    for (let i = 0; i < 60; i++) big = addModule(big, `module_number_${i}`, { source: "free", startsAt: T0, expiresAt: T0 + DAY });
    expect(() => buildClaims({ tenantId: "pkl", role: "cashier", sub: big })).toThrow(ClaimsTooLargeError);
  });
  it("claims from a mirror equal claims from the subscription", () => {
    expect(buildClaims({ tenantId: "pkl", role: "admin", sub: toMirror(s) })).toEqual(buildClaims({ tenantId: "pkl", role: "admin", sub: s }));
  });
  it("mirror has state for the app and works with moduleState", () => {
    const m = toMirror(s);
    expect(m).toMatchObject({ status: "active", packageName: "POS Basic", version: 1, limits: { courts: 4 } });
    expect(moduleState(m, "core", T0)).toBe("active");
  });
});
