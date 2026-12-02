import { describe, expect, it } from "vitest";
import { addLine, cashChange, packagePrice, lineSig, mkLine, needsOptions, overridePrice, productBlock, setQty, stockUnits, type ModifierGroup, type MenuItem } from "./cart";

const water: MenuItem = { id: "w", name: "Water", categoryId: "d", price: 2500, trackStock: true, stockQty: 10, available: true, active: true };
const coachPkg: MenuItem = {
  id: "pk", name: "Private Coaching", categoryId: "c", price: 100000, type: "package", trackStock: false, available: true, active: true,
  components: [
    { productId: "cf", name: "Coach Fee", categoryId: "c", qty: 1, price: 50000, track: false, mods: ["g1"] },
    { productId: "bl", name: "Balls", categoryId: "c", qty: 2, price: 0, track: true },
  ],
};
const groups: ModifierGroup[] = [{ id: "g1", name: "Coach", selection: "single", required: true, options: [{ id: "o1", name: "Ana", priceDelta: 0 }] }];

describe("cart lines (V1-compatible)", () => {
  it("mkLine copies product fields and package components", () => {
    const l = mkLine(water, [], null);
    expect(l).toMatchObject({ productId: "w", name: "Water", categoryId: "d", unitPrice: 2500, qty: 1, modifiers: [], note: null, track: true });
    expect(l.lineId).toHaveLength(8);
    const p = mkLine(coachPkg, [], null);
    expect(p.track).toBe(false);
    expect(p.pkg).toEqual([{ productId: "cf", name: "Coach Fee", categoryId: "c", qty: 1, price: 50000, track: false }, { productId: "bl", name: "Balls", categoryId: "c", qty: 2, price: 0, track: true }]);
  });
  it("addLine merges identical lines, keeps different modifiers apart, caps at 99", () => {
    let items = addLine([], mkLine(water, [], null));
    items = addLine(items, mkLine(water, [], null));
    expect(items).toHaveLength(1);
    expect(items[0]!.qty).toBe(2);
    items = addLine(items, mkLine(water, [{ groupId: "g", optionId: "x", name: "Cold", priceDelta: 0 }], null));
    expect(items).toHaveLength(2);
    expect(lineSig(items[0]!)).not.toBe(lineSig(items[1]!));
    let many = [{ ...mkLine(water, [], null), qty: 99 }];
    many = addLine(many, mkLine(water, [], null));
    expect(many[0]!.qty).toBe(99);
  });
  it("overridden lines are never merged", () => {
    const o = overridePrice(mkLine(water, [], null), 0, "Spilled, replaced", "2026-11-23T08:00:00Z");
    const items = addLine([o], mkLine(water, [], null));
    expect(items).toHaveLength(2);
  });
  it("setQty to 0 removes the line", () => {
    const l = mkLine(water, [], null);
    expect(setQty([l], l.lineId, 0)).toEqual([]);
    expect(setQty([l], l.lineId, 3)[0]!.qty).toBe(3);
  });
  it("overridePrice keeps the first original price; allows 0, rejects negative", () => {
    const a = overridePrice(mkLine(water, [], null), 2000, "Promo", "t1");
    const b = overridePrice(a, 0, "Free", "t2");
    expect(b).toMatchObject({ unitPrice: 0, origPrice: 2500, ov: { reason: "Free", by: "daily-pin", at: "t2" } });
    expect(() => overridePrice(a, -1, "x", "t")).toThrow();
  });
  it("stockUnits deducts package components × qty, never the package", () => {
    const pk = { ...mkLine(coachPkg, [], null), qty: 3 };
    expect(stockUnits([pk, { ...mkLine(water, [], null), qty: 2 }])).toEqual([
      { productId: "pk", qty: 0, track: false },
      { productId: "cf", qty: 3, track: false },
      { productId: "bl", qty: 6, track: true },
      { productId: "w", qty: 2, track: true },
    ]);
  });
  it("cashChange: short when received < due", () => {
    expect(cashChange(50000, 34000)).toEqual({ ok: true, change: 16000 });
    expect(cashChange(30000, 34000)).toEqual({ ok: false, short: 4000 });
  });
  it("blocks court rentals, coaching with court time and membership plans until their phase", () => {
    expect(productBlock({ ...water, name: "Court Rental 1 hr" })).toBe("booking");
    expect(productBlock({ ...coachPkg, components: [...coachPkg.components!, { productId: "cr", name: "Court Rental", categoryId: "c", qty: 1, price: 50000, track: false }] })).toBe("booking");
    expect(productBlock({ ...water, membershipPlanId: "m1" })).toBe("membership");
    expect(productBlock(water)).toBeNull();
  });
  it("a coaching package can't be sold until its coach fee is set (0 counts as set)", () => {
    const court = { productId: "cr", name: "Court Rental", categoryId: "c", qty: 1, price: 50000, track: false };
    expect(productBlock({ ...coachPkg, needsCoach: true, components: [court] })).toBe("coachFee");
    expect(productBlock({ ...coachPkg, needsCoach: true, coachFee: null, components: [court] })).toBe("coachFee");
    expect(productBlock({ ...coachPkg, needsCoach: true, coachFee: 0, components: [court] })).toBe("booking");
    expect(productBlock({ ...coachPkg, needsCoach: true, coachFee: 80000, components: [court] })).toBe("booking");
  });
  it("package price = item prices + coach fee", () => {
    expect(packagePrice([{ price: 50000 }], 80000)).toBe(130000);
    expect(packagePrice([{ price: 50000 }, { price: 50000 }], 130000)).toBe(230000);
    expect(packagePrice([{ price: 50000 }], null)).toBe(50000);
  });
  it("needsOptions when the product or a package component has modifier groups", () => {
    expect(needsOptions(water, groups)).toBe(false);
    expect(needsOptions({ ...water, modifierGroupIds: ["g1"] }, groups)).toBe(true);
    expect(needsOptions(coachPkg, groups)).toBe(true);
    expect(needsOptions({ ...water, modifierGroupIds: ["missing"] }, groups)).toBe(false);
  });
});

import { addLine as add2, mkLine as mk2 } from "./cart";
describe("booking lines", () => {
  it("never merge, even when identical", () => {
    const p = { id: "cr", name: "Court Rental", categoryId: "c", price: 50000 };
    const l = { ...mk2(p, [], null), booking: { id: "g", date: "2026-11-23", hour: 9, hours: 1, court: 1, kind: "rental" as const, slots: ["2026-11-23_09_c1"] } };
    expect(add2(add2([], l), { ...l, lineId: "x" })).toHaveLength(2);
  });
});
