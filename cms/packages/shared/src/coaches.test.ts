import { describe, expect, it } from "vitest";
import { coachFee, coachSessions, mondayOf } from "./coaches";

const groups = [{ id: "coach", name: "Coach" }, { id: "sz", name: "Size" }];
describe("coach sessions and fees (V1 rules)", () => {
  it("week starts Monday", () => { expect(mondayOf("2026-11-23")).toBe("2026-11-23"); expect(mondayOf("2026-11-29")).toBe("2026-11-23"); expect(mondayOf("2026-11-30")).toBe("2026-11-30"); });
  it("fee: package = coach parts (not court) + their options; single item = list price + options", () => {
    const pkg = { qty: 1, unitPrice: 100000, modifiers: [{ groupId: "coach", optionId: "a", name: "Coach Ana", priceDelta: 5000, forProduct: "cf" }],
      pkg: [{ productId: "cf", name: "Coach Fee", price: 50000, qty: 1 }, { productId: "cr", name: "Court Rental", price: 50000, qty: 1 }] };
    expect(coachFee(pkg, groups)).toBe(55000);
    expect(coachFee({ qty: 2, unitPrice: 30000, origPrice: 40000, modifiers: [{ groupId: "coach", optionId: "a", name: "Ana", priceDelta: 0 }] }, groups)).toBe(80000);
  });
  it("one session per coached line; flags discounts and overrides; booking date wins", () => {
    const o = { id: "o1", orderNo: "x-0001", dateKey: "20261124", status: "charged", customerName: "Juan", subtotal: 100000, total: 90000, discount: { reason: "Promo" },
      items: [{ lineId: "l1", name: "Private Coaching", qty: 1, unitPrice: 100000, lineTotal: 100000, modifiers: [{ groupId: "coach", optionId: "a", name: "Coach Ana", priceDelta: 0 }],
        pkg: [{ productId: "cf", name: "Coach Fee", price: 50000, qty: 1 }, { productId: "cr", name: "Court Rental", price: 50000, qty: 2 }], booking: { date: "2026-11-25", hour: 9, hours: 2 } },
        { lineId: "l2", name: "Water", qty: 1, unitPrice: 2500, modifiers: [] }] };
    const [s, ...rest] = coachSessions([o], groups);
    expect(rest).toHaveLength(0);
    expect(s).toMatchObject({ key: "o1:l1", coachId: "a", date: "2026-11-25", hour: 9, hours: 2, client: "Juan", fee: 50000, clientUnpaid: true });
    expect(s!.flag).toMatch(/Client paid ₱900\.00 instead of ₱1,000\.00 \(Promo\)/);
  });
});
