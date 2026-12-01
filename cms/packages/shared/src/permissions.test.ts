import { describe, expect, it } from "vitest";
import { access, perm, TAB_MODULE, POS_TABS, ADMIN_TABS, POS_MODULES, AN_MODULES, anViews } from "./permissions";
import type { LicenseMirror } from "./licensing";

const NOW = Date.UTC(2026, 10, 23);
const lic = (mods: Record<string, number>, status: LicenseMirror["status"] = "active"): LicenseMirror => ({
  status, packageName: "X", version: 1, limits: { staff: 5, courts: 4, devices: 2 },
  modules: Object.fromEntries(Object.entries(mods).map(([k, v]) => [k, { expiresAt: v }])),
});

describe("permissions", () => {
  it("V1 defaults carried over", () => {
    expect(perm(undefined, "cashier", "vc")).toBe("view");
    expect(perm({ cashier: { vc: "edit" } }, "cashier", "vc")).toBe("edit");
    expect(perm(undefined, "superadmin", "a_data")).toBe("edit");
    expect(perm(undefined, "stacker", "pos")).toBe("hide");
  });
  it("every tab maps to a module", () => {
    for (const [k] of [...POS_TABS, ...ADMIN_TABS]) expect(TAB_MODULE[k]).toBeTruthy();
  });
  it("superadmin edits when module active", () => {
    expect(access("inv", "superadmin", undefined, lic({ inventory: NOW + 1000 }), NOW)).toBe("edit");
  });
  it("Loyalty Points is licensed apart from Membership; owners only by default", () => {
    expect(access("a_loy", "owner", undefined, lic({ membership: NOW + 1000 }), NOW)).toBe("hide");
    expect(access("a_loy", "owner", undefined, lic({ loyalty: NOW + 1000 }), NOW)).toBe("edit");
    expect(access("a_loy", "admin", undefined, lic({ loyalty: NOW + 1000 }), NOW)).toBe("hide");
  });
  it("expired module caps at view", () => {
    expect(access("inv", "cashier", undefined, lic({ inventory: NOW - 1 }), NOW)).toBe("view");
  });
  it("absent module hides even for superadmin; hidden perm stays hidden", () => {
    expect(access("inv", "superadmin", undefined, lic({}), NOW)).toBe("hide");
    expect(access("a_dash", "cashier", undefined, lic({ core: NOW + 1000 }), NOW)).toBe("hide");
  });
  it("Investors tab: owner edits, admin views, cashier hidden", () => {
    const L = lic({ investor: NOW + 1000 });
    expect(access("a_invr", "owner", undefined, L, NOW)).toBe("edit");
    expect(access("a_invr", "admin", undefined, L, NOW)).toBe("view");
    expect(access("a_invr", "cashier", undefined, L, NOW)).toBe("hide");
    expect(access("a_invr", "owner", undefined, lic({ analytics: NOW + 1000 }), NOW)).toBe("hide");
  });
  it("analytics modules sit together; Investors tab follows Ledger", () => {
    const ids = POS_MODULES.map((m) => m[0] as string), i = ids.indexOf("analytics");
    expect(ids.slice(i, i + 4)).toEqual(["analytics", "ownerAnalytics", "investor", "growth"]);
    expect(AN_MODULES).toEqual(["analytics", "ownerAnalytics", "investor", "growth"]);
    const tabs = ADMIN_TABS.map((t) => t[0] as string);
    expect(tabs.indexOf("a_invr")).toBe(tabs.indexOf("a_led") + 1);
  });
  it("a_an shows with only ownerAnalytics", () => {
    expect(access("a_an", "owner", undefined, lic({ core: NOW + 1000, ownerAnalytics: NOW + 1000 }), NOW)).toBe("edit");
  });
  it("a_an is view when every analytics module expired", () => {
    expect(access("a_an", "owner", undefined, lic({ analytics: NOW - 1, ownerAnalytics: NOW - 1 }), NOW)).toBe("view");
  });
  it("a_an hides with none of the four", () => {
    expect(access("a_an", "owner", undefined, lic({ core: NOW + 1000 }), NOW)).toBe("hide");
  });
  it("anViews order", () => {
    const st = (on: string[]) => (m: string) => (on.includes(m) ? "active" as const : "absent" as const);
    expect(anViews(st(["analytics", "openPlay", "queuing", "ownerAnalytics"]))).toEqual(["overview", "openplay", "owner"]);
    expect(anViews(st(["ownerAnalytics"]))).toEqual(["owner"]);
    expect(anViews(st(["analytics", "openPlay"]))).toEqual(["overview"]);
    expect(anViews(st(["analytics", "openPlay", "queuing", "ownerAnalytics", "investor", "growth"]))).toEqual(["overview", "openplay", "owner", "investors", "growth"]);
    expect(anViews(st(["growth"]))).toEqual(["growth"]);
    expect(anViews(st(["investor"]))).toEqual(["investors"]);
  });
  it("suspended→ view at most", () => {
    expect(access("pos", "cashier", undefined, lic({ core: NOW + 1000 }, "suspended"), NOW)).toBe("view");
  });
  it("coach role sees no POS or admin tab (coach view replaces them)", () => {
    for (const [k] of [...POS_TABS, ...ADMIN_TABS]) expect(perm(undefined, "coach", k)).toBe("hide");
  });
});
