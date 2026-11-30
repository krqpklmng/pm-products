import { describe, expect, it } from "vitest";
import { buildLedger } from "../ledger";
import { buildOrder } from "./order";
import { creditSpent, creditSplit, tendered } from "./credit";
import { shiftTotals } from "./shift";

const line = { lineId: "a", productId: "p", name: "Court Rental", categoryId: "c", unitPrice: 50000, qty: 1, modifiers: [], track: false, note: null };
const base = { items: [line] as never, discount: null, referenceNo: null, cashierId: "u", cashierName: null, shiftId: "s", orderNo: "1", dateKey: "20261125", customerName: "Ana", customerId: "c1" };

describe("paying with account credit", () => {
  it("splits: credit first, the rest another way", () => {
    expect(creditSplit(15000, 50000)).toEqual({ used: 15000, rest: 35000 });
    expect(creditSplit(80000, 50000)).toEqual({ used: 50000, rest: 0 });
    expect(creditSplit(-5, 50000)).toEqual({ used: 0, rest: 50000 });
  });
  it("credit and cash", () => {
    const o = buildOrder({ ...base, method: "cash", received: 40000, creditUsed: 15000 });
    expect(o).toMatchObject({ status: "paid", total: 50000, amountPaid: 50000, balanceDue: 0, payment: { method: "cash", amountDue: 50000, amountReceived: 40000, change: 5000, creditUsed: 15000 } });
    expect(tendered(o)).toBe(35000);
    expect(creditSpent(o)).toBe(15000);
  });
  it("credit and GCash keeps the reference", () => {
    const o = buildOrder({ ...base, method: "gcash_maya", received: 35000, referenceNo: "99", creditUsed: 15000 });
    expect(o.payment).toMatchObject({ method: "gcash_maya", referenceNo: "99", change: 0, creditUsed: 15000 });
  });
  it("credit that covers everything is a credit sale", () => {
    const o = buildOrder({ ...base, method: "cash", received: 0, creditUsed: 50000 });
    expect(o.payment).toMatchObject({ method: "credit", amountReceived: 50000, change: 0, referenceNo: null });
    expect(tendered(o)).toBe(0);
    expect(creditSpent(o)).toBe(50000);
  });
  it("refuses what can't work", () => {
    expect(() => buildOrder({ ...base, method: "cash", received: 34999, creditUsed: 15000 })).toThrow(/short/i);
    expect(() => buildOrder({ ...base, customerId: null, method: "cash", received: 50000, creditUsed: 15000 })).toThrow(/account/);
    expect(() => buildOrder({ ...base, method: "cash", received: 50000, creditUsed: 50001 })).toThrow(/more than/);
    expect(() => buildOrder({ ...base, method: "charge", received: 0, creditUsed: 15000 })).toThrow(/cash, GCash \/ Maya or card/);
  });
  it("orders without credit are unchanged", () => {
    const o = buildOrder({ ...base, method: "cash", received: 50000 });
    expect("creditUsed" in o.payment).toBe(false);
    expect(tendered(o)).toBe(50000);
    expect(creditSpent(o)).toBe(0);
  });
  it("the drawer only expects the cash part", () => {
    const o = { status: "paid", total: 50000, payment: { method: "cash", creditUsed: 15000 } }, g = { status: "paid", total: 20000, payment: { method: "gcash_maya", creditUsed: 5000 } }, c = { status: "paid", total: 7000, payment: { method: "credit" } };
    const r = shiftTotals(1000, [o, g, c]);
    expect(r.totals).toMatchObject({ cashSales: 35000, gcashMayaSales: 15000, creditSales: 27000, ordersCount: 3 });
    expect(r.expected).toBe(36000);
    expect("creditSales" in shiftTotals(0, [{ status: "paid", total: 1, payment: { method: "cash" } }]).totals).toBe(false);
  });
  it("a late void refunds only the cash part", () => {
    const T = (s: string) => Date.parse(s + ":00+08:00");
    const r = buildLedger({ openings: { start: "2026-11-24", balances: {} }, accounts: [{ id: "drawer", name: "Drawer" }], shifts: [{ id: "s1", openedAt: T("2026-11-24T08:00"), closedAt: T("2026-11-24T22:00"), openingCash: 0, countedCash: 35000, totals: { cashSales: 35000 } }],
      payments: [], restocks: [], entries: [], voids: [{ id: "o", shiftId: "s1", total: 50000, payment: { method: "cash", creditUsed: 15000 }, voidedAt: T("2026-11-25T09:00") }], now: T("2026-11-25T12:00") } as never);
    expect(r.balances.drawer).toBe(0);
  });
});

describe("card payments", () => {
  it("card needs a reference", () => expect(() => buildOrder({ ...base, method: "card", received: 50000, referenceNo: null })).toThrow(/approval code/));
  it("card order", () => expect(buildOrder({ ...base, method: "card", received: 50000, referenceNo: "1234" }).payment).toMatchObject({ method: "card", referenceNo: "1234", change: 0, amountReceived: 50000 }));
  it("credit + card", () => expect(buildOrder({ ...base, method: "card", received: 35000, referenceNo: "1234", creditUsed: 15000 }).payment).toMatchObject({ method: "card", creditUsed: 15000 }));
  it("shift totals: card, not in expected cash", () => {
    const r = shiftTotals(0, [{ status: "paid", total: 50000, payment: { method: "card" } }], { settlements: [{ method: "card", amount: 2000 }], reversals: [{ method: "card", amount: 500 }] });
    expect(r.totals).toMatchObject({ cardSales: 50000, cardSettlements: 2000, cardReversals: 500 }); expect(r.expected).toBe(0);
  });
  it("no card keys when there is none", () => { const t = shiftTotals(0, []).totals; expect("cardSales" in t || "cardSettlements" in t || "cardReversals" in t).toBe(false); });
});
