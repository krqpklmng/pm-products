import { describe, expect, it } from "vitest";
import { SETTINGS_TABS, access, coachAccess, coachPerm, COACH_KEYS, perm, TAB_MODULE, POS_TABS, ADMIN_TABS, POS_MODULES, AN_MODULES, anViews } from "./permissions";
import type { TabKey } from "./permissions";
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
  it("consignment tabs", () => {
    const L = lic({ core: NOW + 1000, consignment: NOW + 1000 });
    expect(access("cons", "cashier", undefined, L, NOW)).toBe("edit");
    expect(access("a_cons", "cashier", undefined, L, NOW)).toBe("hide");
    expect(access("a_cons", "cashier", { cashier: { a_cons: "edit" } }, L, NOW)).toBe("hide"); // managers only
    expect(access("a_cons", "stacker", { stacker: { a_cons: "view" } }, L, NOW)).toBe("hide");
    expect(access("a_cons", "admin", undefined, L, NOW)).toBe("edit");
    expect(access("cons", "stacker", undefined, L, NOW)).toBe("hide");
    expect(access("cons", "admin", undefined, lic({ core: NOW + 1000 }), NOW)).toBe("hide");
    expect(access("cons", "cashier", undefined, lic({ core: NOW + 1000, consignment: NOW - 1 }), NOW)).toBe("view");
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
  it("schedule: staff view it, managers edit it, coach role does not see it", () => {
    const L = lic({ core: NOW + 1000 });
    expect(access("sched", "cashier", undefined, L, NOW)).toBe("view");
    expect(perm(undefined, "stacker", "sched")).toBe("view");
    for (const r of ["admin", "owner", "superadmin"]) expect(perm(undefined, r, "sched")).toBe("edit");
    expect(perm(undefined, "coach", "sched")).toBe("hide");
  });
  it("coach role sees no POS or admin tab (coach view replaces them)", () => {
    for (const [k] of [...POS_TABS, ...ADMIN_TABS]) expect(perm(undefined, "coach", k)).toBe("hide");
  });
});

describe("coach permissions (split)", () => {
  const L = lic({ coaches: NOW + 864e5 });
  it("defaults: cashier runs the schedule and requests; admins and owners do everything", () => {
    expect(COACH_KEYS.map(([k]) => coachPerm(undefined, "cashier", k))).toEqual(["edit", "edit", "hide", "hide"]);
    expect(COACH_KEYS.map(([k]) => coachPerm(undefined, "admin", k))).toEqual(["edit", "edit", "edit", "edit"]);
    expect(COACH_KEYS.map(([k]) => coachPerm(undefined, "owner", k))).toEqual(["edit", "edit", "edit", "edit"]);
    expect(COACH_KEYS.map(([k]) => coachPerm(undefined, "stacker", k))).toEqual(["hide", "hide", "hide", "hide"]);
    expect(COACH_KEYS.map(([k]) => coachPerm(undefined, "coach", k))).toEqual(["hide", "hide", "hide", "hide"]);
  });
  it("an old saved Coaches level never lowers the new defaults", () => {
    expect(coachPerm({ admin: { a_coach: "view" } }, "admin", "a_coach_pay")).toBe("edit");
    expect(coachPerm({ cashier: { a_coach: "hide" } }, "cashier", "a_coach_avail")).toBe("edit");
    expect(coachPerm({ cashier: { a_coach: "edit" } }, "cashier", "a_coach_pay")).toBe("edit");
  });
  it("a saved value for the new key wins", () => {
    expect(coachPerm({ admin: { a_coach_pay: "view" } }, "admin", "a_coach_pay")).toBe("view");
    expect(coachPerm({ cashier: { a_coach_req: "hide" } }, "cashier", "a_coach_req")).toBe("hide");
    expect(coachPerm({ superadmin: { a_coach_pay: "hide" } }, "superadmin", "a_coach_pay")).toBe("edit");
  });
  it("the Coaches tab shows when any of the four is visible, at the highest level", () => {
    expect(access("a_coach", "cashier", undefined, L, NOW)).toBe("edit");
    expect(access("a_coach", "stacker", undefined, L, NOW)).toBe("hide");
    expect(access("a_coach", "cashier", { cashier: { a_coach_avail: "view", a_coach_req: "hide" } }, L, NOW)).toBe("view");
    expect(coachAccess("a_coach_avail", "cashier", undefined, null, NOW)).toBe("hide");
  });
});

describe("payroll", () => {
  it("payroll tabs: owner/superadmin edit, others hide, licensed by payroll", () => {
    for (const k of ["a_pay", "a_payset"]) {
      expect(TAB_MODULE[k as TabKey]).toBe("payroll");
      expect(perm(undefined, "owner", k)).toBe("edit");
      expect(perm(undefined, "superadmin", k)).toBe("edit");
      for (const r of ["admin", "cashier", "stacker", "coach"]) expect(perm(undefined, r, k)).toBe("hide");
    }
    expect(SETTINGS_TABS).toContain("a_payset");
    expect(POS_MODULES.map((m) => m[0])).toContain("payroll");
  });
});
