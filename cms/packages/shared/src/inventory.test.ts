import { describe, expect, it } from "vitest";
import { latestCost, marginPct, restockDelta, restockTotals, soldBy, stockStatus } from "./inventory";

describe("inventory (V1 rules)", () => {
  it("stock status", () => {
    expect(stockStatus({ stockQty: -1 })).toBe("neg");
    expect(stockStatus({ stockQty: 0 })).toBe("out");
    expect(stockStatus({ stockQty: 3, lowStockThreshold: 5 })).toBe("low");
    expect(stockStatus({ stockQty: 9, lowStockThreshold: 5 })).toBe("ok");
    expect(stockStatus({ stockQty: 1 })).toBe("ok");
  });
  it("margin %", () => { expect(marginPct({ price: 2500, lastCost: 1500 })).toBe(40); expect(marginPct({ price: 2500 })).toBeNull(); });
  it("restock totals and stock change on edit", () => {
    expect(restockTotals([{ qty: 2, unitCost: 1500 }], [{ amount: 500 }])).toEqual({ itemsTotal: 3000, chargesTotal: 500, total: 3500 });
    expect(restockDelta([{ productId: "w", qty: 24 }], [{ productId: "w", qty: 20 }, { productId: "g", qty: 6 }])).toEqual({ w: -4, g: 6 });
  });
  it("latest cost comes from the newest non-void restock", () => {
    const r = [
      { id: "a", date: "2026-11-01", status: "active", supplier: "A", items: [{ productId: "w", unitCost: 1400 }], createdAt: 1 },
      { id: "b", date: "2026-11-10", status: "void", supplier: "B", items: [{ productId: "w", unitCost: 9999 }], createdAt: 2 },
      { id: "c", date: "2026-11-05", status: "active", supplier: "C", items: [{ productId: "w", unitCost: 1500 }], createdAt: 3 },
    ];
    expect(latestCost(r, "w")).toEqual({ lastCost: 1500, lastCostAt: "2026-11-05", lastRestockAt: "2026-11-05", lastSupplier: "C" });
    expect(latestCost([], "w")).toEqual({ lastCost: null, lastCostAt: null, lastRestockAt: null, lastSupplier: null });
  });
  it("units sold, packages count their parts", () => {
    expect(soldBy([{ status: "paid", items: [{ productId: "w", qty: 2 }, { productId: "p", qty: 1, pkg: [{ productId: "w", qty: 3 }] }] }, { status: "void", items: [{ productId: "w", qty: 9 }] }])).toEqual({ w: 5 });
  });
});
