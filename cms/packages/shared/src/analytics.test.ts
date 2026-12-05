import { describe, expect, it } from "vitest";
import { costOn, incomeBy, lineShare, streamOf, storeProfit } from "./analytics";

describe("analytics (V1 rules)", () => {
  it("income streams", () => {
    expect(streamOf({ openPlay: { key: "k" } }, { name: "x" })).toBe("op");
    expect(streamOf({}, { name: "Open Play" })).toBe("op");
    expect(streamOf({}, { name: "Private Coaching", pkg: [{ name: "Court Rental" }] })).toBe("coach");
    expect(streamOf({}, { name: "Court Rental 1 hr" })).toBe("court");
    expect(streamOf({}, { name: "Iced Tea" })).toBe("store");
  });
  it("line share follows order discounts", () => {
    expect(lineShare({ subtotal: 10000, total: 8000 }, { lineTotal: 5000 })).toBe(4000);
    expect(lineShare({ subtotal: 0, total: 0 }, { lineTotal: 5000 })).toBe(0);
  });
  it("income by stream skips voids", () => {
    const os = [{ status: "paid", subtotal: 3000, total: 3000, items: [{ name: "Iced Tea", lineTotal: 1000 }, { name: "Court Rental", lineTotal: 2000 }] }, { status: "void", subtotal: 999, total: 999, items: [{ name: "Iced Tea", lineTotal: 999 }] }];
    expect(incomeBy(os)).toEqual({ court: 2000, coach: 0, op: 0, store: 1000, mem: 0, ev: 0 });
  });
  it("store profit uses the cost on the sale date", () => {
    const rs = [{ status: "active", date: "2026-11-01", items: [{ productId: "w", unitCost: 1000 }] }, { status: "active", date: "2026-11-10", items: [{ productId: "w", unitCost: 1200 }] }];
    expect(costOn(rs, "w", "2026-11-05")).toBe(1000);
    expect(costOn(rs, "w", "2026-10-01")).toBeNull();
    const os = [{ status: "paid", dateKey: "20261111", subtotal: 5000, total: 5000, items: [{ productId: "w", name: "Water", qty: 2, lineTotal: 5000 }] }, { status: "paid", dateKey: "20261111", subtotal: 900, total: 900, items: [{ productId: "x", name: "Chips", qty: 1, lineTotal: 900 }] }];
    expect(storeProfit(os, rs)).toMatchObject({ withCost: 5000, cogs: 2400, gross: 2600, noCost: 900, top: [{ name: "Water", qty: 2, sales: 5000 }, { name: "Chips", qty: 1, sales: 900 }] });
  });
  it("store profit costs consigned items at the consignor price", () => {
    const rs = [{ status: "active", date: "2026-11-01", items: [{ productId: "w", unitCost: 2000 }] }];
    const os = [{ status: "paid", dateKey: "20261201", subtotal: 20000, total: 20000, items: [{ productId: "p1", name: "Paddle", qty: 1, lineTotal: 15000 }, { productId: "w", name: "Water", qty: 1, lineTotal: 5000 }], consign: [{ productId: "p1", qty: 1, cost: 10000 }] }];
    expect(storeProfit(os, rs)).toMatchObject({ withCost: 20000, cogs: 12000, gross: 8000, noCost: 0 });
  });
  it("same consigned product on two lines is costed once", () => {
    const os = [{ status: "paid", dateKey: "20261201", subtotal: 12000, total: 12000, items: [{ productId: "p1", name: "Paddle", qty: 1, lineTotal: 6000 }, { productId: "p1", name: "Paddle", qty: 1, lineTotal: 6000 }], consign: [{ productId: "p1", qty: 2, cost: 4000 }] }];
    expect(storeProfit(os, [])).toMatchObject({ cogs: 8000, noCost: 0 });
  });
});

describe("streamOf, new streams", () => {
  it("membership plan lines are mem", () => expect(streamOf({}, { name: "Gold 1 month", plan: { id: "p" } })).toBe("mem"));
  it("membership category is mem", () => expect(streamOf({}, { name: "Renewal", categoryId: "membership" })).toBe("mem"));
  it("event category is ev", () => expect(streamOf({}, { name: "Tournament fee", categoryId: "c9" }, new Set(["c9"]))).toBe("ev"));
  it("without evCats, the same line is store", () => expect(streamOf({}, { name: "Tournament fee", categoryId: "c9" })).toBe("store"));
  it("open play still wins over an event category", () => expect(streamOf({ openPlay: {} }, { name: "x", categoryId: "c9" }, new Set(["c9"]))).toBe("op"));
  it("incomeBy has all six keys", () => expect(Object.keys(incomeBy([]))).toEqual(["court", "coach", "op", "store", "mem", "ev"]));
});
