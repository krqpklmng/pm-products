import { describe, expect, it } from "vitest";
import { loyaltyCount, loyaltyDays, loyaltyEvery, loyaltyMarks, loyaltyStamps, newLoyaltyVoucher } from "./loyalty";

const o = (x: object = {}) => ({ loyalty: true, status: "paid", ...x });

describe("loyalty stamps", () => {
  it("counts only marked orders that are fully paid and not cancelled", () => {
    expect(loyaltyCount([o(), o({ loyalty: undefined }), o({ status: "charged" }), o({ status: "void" }), o({ slotCancelled: { as: "credit" } })])).toBe(1);
  });
  it("takes away stamps already used, never below zero", () => {
    expect(loyaltyStamps(Array(12).fill(o()), 10)).toBe(2);
    expect(loyaltyStamps([o()], 10)).toBe(0);
    expect(loyaltyStamps([o()], undefined)).toBe(1);
  });
  it("marks cash, GCash, credit and settle later, but not free or zero-priced slots", () => {
    for (const m of ["cash", "gcash_maya", "credit", "charge"]) expect(loyaltyMarks(m, 25000)).toBe(true);
    expect(loyaltyMarks("voucher", 0)).toBe(false);
    expect(loyaltyMarks("cash", 0)).toBe(false);
  });
});

describe("loyalty settings", () => {
  it("defaults and limits", () => {
    expect([loyaltyEvery({}), loyaltyEvery({ loyaltyEvery: 0 }), loyaltyEvery({ loyaltyEvery: 99 }), loyaltyEvery({ loyaltyEvery: 8 })]).toEqual([10, 1, 50, 8]);
    expect([loyaltyDays({}), loyaltyDays({ loyaltyVoucherDays: 0 })]).toEqual([30, 0]);
  });
  it("voucher has one use and an expiry, or none when days is 0", () => {
    expect(newLoyaltyVoucher("LP-ABCDE", { id: "c1", name: "Juan" }, {}, "2026-11-26")).toEqual({ code: "LP-ABCDE", label: "Loyalty, Juan", maxUses: 1, uses: 0, status: "unused", expires: "2026-12-26", customerId: "c1", source: "loyalty" });
    expect(newLoyaltyVoucher("LP-ABCDE", { id: "c1", name: "Juan" }, { loyaltyVoucherDays: 0 }, "2026-11-26").expires).toBeNull();
  });
});
