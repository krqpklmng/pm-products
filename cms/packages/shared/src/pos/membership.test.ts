import { describe, expect, it } from "vitest";
import { memIdOf, membershipPeriods, memStatus, nextStart, priceLines, savingsOf } from "./membership";
import { mkLine } from "./cart";

const set = { memberIdPrefix: "PM-", memberGraceDays: 3, memberExpiringDays: 7, membershipEnabled: true };
describe("membership status (V1 rules)", () => {
  it("none/active/soon/grace/expired", () => {
    expect(memStatus({}, set, "2026-11-23")).toBe("none");
    expect(memStatus({ memberId: "PM-00001", expiresOn: "2026-12-31" }, set, "2026-11-23")).toBe("active");
    expect(memStatus({ memberId: "PM-00001", expiresOn: "2026-11-28" }, set, "2026-11-23")).toBe("soon");
    expect(memStatus({ memberId: "PM-00001", expiresOn: "2026-11-21" }, set, "2026-11-23")).toBe("grace");
    expect(memStatus({ memberId: "PM-00001", expiresOn: "2026-11-10" }, set, "2026-11-23")).toBe("expired");
  });
  it("member ids and next start", () => {
    expect(memIdOf(set, 7)).toBe("PM-00007");
    expect(nextStart({ expiresOn: "2026-12-31" }, "2026-11-23")).toBe("2027-01-01");
    expect(nextStart({ expiresOn: "2026-11-01" }, "2026-11-23")).toBe("2026-11-23");
  });
});

describe("member prices on cart lines", () => {
  const prods = [{ id: "w", name: "Water", categoryId: "d", price: 2500, memberPrice: 2000 }, { id: "x", name: "Chips", categoryId: "s", price: 5000 }];
  it("applies member price while active, restores SRP otherwise; leaves overrides alone", () => {
    const lines = [{ ...mkLine(prods[0]!, [], null), qty: 2 }, mkLine(prods[1]!, [], null)];
    const on = priceLines(lines, prods, { memberId: "PM-00001", expiresOn: "2026-12-31" }, set, "2026-11-23");
    expect(on[0]).toMatchObject({ unitPrice: 2000, srp: 2500, memberId: "PM-00001" });
    expect(on[1]!.unitPrice).toBe(5000);
    expect(savingsOf(on)).toBe(1000);
    const off = priceLines(on, prods, null, set, "2026-11-23");
    expect(off[0]).toMatchObject({ unitPrice: 2500 });
    expect(off[0]).not.toHaveProperty("srp");
  });
});

describe("membership periods sold in one order", () => {
  it("back-to-back periods; new member gets next number", () => {
    const plan = { id: "m1", name: "Monthly", categoryId: "membership", price: 50000, membershipPlanId: "p1", memLenN: 1, memLenU: "months" as const };
    const lines = [{ ...mkLine(plan, [], null), qty: 2, plan: { id: "p1", n: 1, u: "months" as const } }];
    const r = membershipPeriods({ id: "c1", name: "Juan" }, lines, set, "2026-11-19", () => 12);
    expect(r.periods.map((p) => [p.start, p.end])).toEqual([["2026-11-19", "2026-12-18"], ["2026-12-19", "2027-01-18"]]);
    expect(r.customer).toMatchObject({ isMember: true, memberId: "PM-00012", memberNo: 12, expiresOn: "2027-01-18", memberStart: "2026-11-19", planId: "p1" });
    expect(r.newMemberNo).toBe(12);
    expect(r.periods[1]!.renewal).toBe(true);
  });
  it("renewal continues after the current expiry", () => {
    const plan = { id: "m1", name: "Monthly", categoryId: "membership", price: 50000 };
    const lines = [{ ...mkLine(plan, [], null), plan: { id: "p1", n: 1, u: "months" as const } }];
    const r = membershipPeriods({ id: "c1", name: "Juan", memberId: "PM-00003", memberNo: 3, expiresOn: "2026-12-05", memberStart: "2026-06-06" }, lines, set, "2026-11-23", () => 99);
    expect(r.periods[0]).toMatchObject({ start: "2026-12-06", end: "2027-01-05", renewal: true });
    expect(r.newMemberNo).toBeNull();
    expect(r.customer.memberId).toBe("PM-00003");
  });
});
