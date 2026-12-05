import { describe, expect, it } from "vitest";
import {
  consignLines, consignProfit, consignorTotals, moveAmount, payoutState, statement, unmarkBlock, unpaidMoves, voidLines,
  type ConsignMove, type ConsignPayout,
} from "./consignment";

const IT = {
  p1: { consignorId: "c1", consignorName: "Marco", cost: 300000, active: true },
  p2: { consignorId: "c2", consignorName: "Dink", cost: 40000, active: false },
};

let n = 0;
const mv = (o: Partial<ConsignMove>): ConsignMove => ({
  id: `m${++n}`, type: "sale", consignorId: "c1", consignorName: "Marco", productId: "p1", productName: "Perseus",
  qty: 1, cost: 300000, amount: 300000, orderId: null, orderNo: null, date: "", dateKey: "20261201", reason: null,
  payoutId: null, staffId: "s", staffName: null, ...o,
});
const po = (o: Partial<ConsignPayout>): ConsignPayout => ({
  id: "P1", consignorId: "c1", consignorName: "Marco", upTo: "", upToKey: "20261115", moveIds: [],
  adjustments: [], linesTotal: 0, total: 0, status: "final", expenseId: null, ...o,
});

describe("consignment", () => {
  it("moveAmount", () => {
    expect(moveAmount("sale", 2, 300000)).toBe(600000);
    expect(moveAmount("void", 1, 300000)).toBe(-300000);
    expect(Object.is(moveAmount("void", 2, 0), 0)).toBe(true);
    expect(moveAmount("delivery", 5, 300000)).toBe(0);
    expect(moveAmount("pullout", 5, 300000)).toBe(0);
    expect(moveAmount("damage", 1, 40000)).toBe(40000);
  });

  it("consignLines merges, skips inactive, non-consigned and qty 0 (package header)", () => {
    expect(consignLines([{ productId: "pk", qty: 0 }, { productId: "p1", qty: 1 }, { productId: "p1", qty: 2 }, { productId: "p2", qty: 1 }, { productId: "x", qty: 1 }], IT, { p1: "Perseus" }))
      .toEqual([{ productId: "p1", productName: "Perseus", consignorId: "c1", consignorName: "Marco", qty: 3, cost: 300000 }]);
  });

  it("consignLines covers a consigned package component", () => {
    expect(consignLines([{ productId: "pk", qty: 0 }, { productId: "p1", qty: 4 }], IT, { p1: "Perseus" })[0]!.qty).toBe(4);
  });

  it("voidLines uses the order snapshot, not today's price", () => {
    const snap = [{ productId: "p1", productName: "Perseus", consignorId: "c1", consignorName: "Marco", qty: 1, cost: 250000 }];
    expect(voidLines(snap)).toEqual(snap);
    expect(voidLines(undefined)).toEqual([]);
  });

  it("unpaidMoves", () => {
    const a = mv({ id: "a", dateKey: "20261201" });
    const b = mv({ id: "b", dateKey: "20261205" });
    const c = mv({ id: "c", type: "damage", dateKey: "20261202", payoutId: "P1" });
    const d = mv({ id: "d", type: "delivery", amount: 0, dateKey: "20261202" });
    const e = mv({ id: "e", type: "void", amount: -300000, dateKey: "20261130" });
    expect(unpaidMoves([b, a, c, d, e], "20261204").map((m) => m.id)).toEqual(["e", "a"]);
  });

  it("payoutState", () => {
    expect(payoutState(po({ expenseId: null }), new Set())).toBe("paid");
    expect(payoutState(po({ expenseId: "e1" }), new Set())).toBe("for_payment");
    expect(payoutState(po({ expenseId: "e1" }), new Set(["e1"]))).toBe("paid");
    expect(payoutState(po({ status: "draft" }), new Set())).toBeNull();
    expect(payoutState(po({ status: "void" }), new Set())).toBeNull();
  });

  it("consignorTotals: owed / forPayment / paid; a line on a draft payout counts as owed", () => {
    const moves = [
      mv({ id: "1", amount: 100 }),                                   // unpaid
      mv({ id: "2", amount: 200, payoutId: "D" }),                    // draft -> owed
      mv({ id: "3", amount: 400, payoutId: "V" }),                    // void -> owed
      mv({ id: "4", amount: 800, payoutId: "F" }),                    // final, for payment
      mv({ id: "5", type: "delivery", amount: 0 }),                   // not owed type
      mv({ id: "6", consignorId: "c2", amount: 50 }),
    ];
    const payouts = [
      po({ id: "D", status: "draft", total: 200 }),
      po({ id: "V", status: "void", total: 400 }),
      po({ id: "F", expenseId: "e1", total: 800 }),
      po({ id: "G", expenseId: "e2", total: 1600 }),
      po({ id: "H", consignorId: "c3", expenseId: null, total: 3200 }),
    ];
    expect(consignorTotals(moves, payouts, new Set(["e2"]))).toEqual({
      c1: { owed: 700, forPayment: 800, paid: 1600 },
      c2: { owed: 50, forPayment: 0, paid: 0 },
      c3: { owed: 0, forPayment: 0, paid: 3200 },
    });
  });

  it("statement: matches the mockup numbers", () => {
    const moves = [
      mv({ id: "del", type: "delivery", qty: 10, amount: 0, dateKey: "20261101" }),
      mv({ id: "s1", qty: 2, amount: 600000, dateKey: "20261112", payoutId: "P1" }),
      mv({ id: "s2", qty: 1, amount: 300000, dateKey: "20261128" }),
      mv({ id: "s3", qty: 2, cost: 480000, amount: 960000, dateKey: "20261201" }),
      mv({ id: "s4", qty: 1, amount: 300000, dateKey: "20261204" }),
      mv({ id: "other", consignorId: "c2", amount: 999, dateKey: "20261201" }),
      mv({ id: "old", amount: 777, dateKey: "20261031" }),
    ];
    const payouts = [po({ id: "P1", moveIds: ["s1"], linesTotal: 600000, total: 600000, expenseId: "e1" })];
    const s = statement(moves, payouts, new Set(), "c1", "20261101", "20261204");
    expect(s).toMatchObject({ total: 2160000, paid: 0, forPayment: 600000, balance: 1560000, delivered: 10, soldQty: 6, pulled: 0, damagedQty: 0 });
    expect(s.sold).toHaveLength(4);
    expect(s.adjustments).toEqual([]);
  });

  it("statement: adjustments, voids, damage, paid split", () => {
    const moves = [
      mv({ id: "s1", qty: 2, amount: 600000, dateKey: "20261110", payoutId: "P1" }),
      mv({ id: "v1", type: "void", qty: 1, amount: -300000, dateKey: "20261111" }),
      mv({ id: "d1", type: "damage", qty: 1, amount: 300000, dateKey: "20261112" }),
      mv({ id: "p1", type: "pullout", qty: 3, amount: 0, dateKey: "20261113" }),
    ];
    const payouts = [
      po({ id: "P1", expenseId: "e1", adjustments: [{ label: "Bank fee", amount: -5000 }], linesTotal: 600000, total: 595000 }),
      po({ id: "P2", status: "void", adjustments: [{ label: "x", amount: 1 }] }),
    ];
    const s = statement(moves, payouts, new Set(["e1"]), "c1", "20261101", "20261130");
    expect(s).toMatchObject({ total: 595000 + 300000 - 300000 + 0 - 0, paid: 595000, forPayment: 0, balance: 0, soldQty: 2, pulled: 3, damagedQty: 1 });
    expect(s.voids).toHaveLength(1);
    expect(s.damaged).toHaveLength(1);
    expect(s.adjustments).toEqual([{ label: "Bank fee", amount: -5000, upTo: "" }]);
  });

  it("unmarkBlock", () => {
    expect(unmarkBlock(1, 0)).toMatch(/stock/);
    expect(unmarkBlock(0, 2)).toMatch(/open lines/);
    expect(unmarkBlock(0, 0)).toBeNull();
  });
});

describe("consignProfit", () => {
  const cl = (o: { productId?: string; consignorId?: string; consignorName?: string; qty?: number; cost?: number }) =>
    ({ productId: "p1", productName: "x", consignorId: "c1", consignorName: "Marco", qty: 1, cost: 10000, ...o });
  it("per consignor, after discount, voids skipped", () => {
    const A = { status: "paid", dateKey: "20261201", subtotal: 20000, total: 18000, items: [{ productId: "p1", lineTotal: 15000, qty: 1 }, { productId: "w", lineTotal: 5000, qty: 1 }], consign: [cl({})] };
    expect(consignProfit([A, { ...A, status: "void" }])).toEqual([{ consignorId: "c1", name: "Marco", qty: 1, sales: 13500, cost: 10000, profit: 3500 }]);
  });
  it("same product on two lines counts sales of both, cost once", () => {
    const o = { status: "paid", dateKey: "20261201", subtotal: 12000, total: 12000, items: [{ productId: "p1", lineTotal: 6000 }, { productId: "p1", lineTotal: 6000 }], consign: [cl({ qty: 2, cost: 4000 })] };
    expect(consignProfit([o])[0]).toMatchObject({ qty: 2, sales: 12000, cost: 8000, profit: 4000 });
  });
  it("renamed consignor stays one row with the latest name", () => {
    const o = (dk: string, name: string) => ({ status: "paid", dateKey: dk, subtotal: 15000, total: 15000, items: [{ productId: "p1", lineTotal: 15000 }], consign: [cl({ consignorName: name })] });
    const r = consignProfit([o("20261203", "New"), o("20261201", "Old")]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ name: "New", qty: 2, sales: 30000 });
  });
  it("fully comped sale is a loss", () => {
    const o = { status: "paid", dateKey: "20261201", subtotal: 0, total: 0, items: [{ productId: "p1", lineTotal: 15000 }], consign: [cl({})] };
    expect(consignProfit([o])[0]).toMatchObject({ sales: 0, cost: 10000, profit: -10000 });
  });
  it("consigned part of a package counts at break-even, not a loss", () => {
    const o = { status: "paid", dateKey: "20261201", subtotal: 50000, total: 50000, items: [{ productId: "pkg", lineTotal: 50000, qty: 1 }], consign: [cl({ productId: "balls", qty: 2, cost: 5000 })] };
    expect(consignProfit([o])[0]).toMatchObject({ qty: 2, sales: 10000, cost: 10000, profit: 0 });
  });
  it("sorted by profit, orders without consign ignored", () => {
    const o = (cid: string, price: number) => ({ status: "paid", dateKey: "20261201", subtotal: price, total: price, items: [{ productId: cid, lineTotal: price }], consign: [cl({ productId: cid, consignorId: cid, cost: 1000 })] });
    const r = consignProfit([o("low", 1100), o("high", 1500), { status: "paid", dateKey: "20261201", subtotal: 900, total: 900, items: [{ productId: "w", lineTotal: 900 }] }]);
    expect(r.map((x) => x.consignorId)).toEqual(["high", "low"]);
  });
});
