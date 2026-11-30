import { describe, expect, it } from "vitest";
import { voidBlock } from "./order";
import { payPlan, salesSplit } from "./salesSplit";

const o = (total: number, method: string, x: object = {}) => ({ status: "paid", total, payment: { method }, ...x });
describe("sales split", () => {
  const list = [o(5000, "cash"), o(2500, "gcash_maya"), o(400, "credit"), { ...o(600, "cash"), payment: { method: "cash", creditUsed: 100 } }, o(0, "voucher"),
    o(300, "charge", { status: "charged", balanceDue: 300, openPlay: { key: "k" } }), o(900, "charge", { status: "charged", balanceDue: 900 }),
    o(800, "charge", { balanceDue: 0 }), o(1000, "charge", { status: "charged", balanceDue: 400 }), o(99999, "cash", { status: "void" }), o(70, "old")];
  it("puts every order in one place and adds up to sales", () => {
    const s = salesSplit(list);
    expect(s).toEqual({ count: 10, sales: 11570, cash: 5500, gcash: 2500, card: 0, credit: 500, settleLater: 300, unpaid: 1300, paidLater: 1400, other: 70 });
    expect(s.cash + s.gcash + s.credit + s.settleLater + s.unpaid + s.paidLater + s.other).toBe(s.sales);
  });
  it("card is its own part, still adding up to sales", () => {
    const s = salesSplit([o(5000, "card"), { ...o(600, "card"), payment: { method: "card", creditUsed: 100 } }]);
    expect(s).toMatchObject({ card: 5500, credit: 100, other: 0, sales: 5600 });
    expect(s.cash + s.gcash + s.card + s.credit + s.settleLater + s.unpaid + s.paidLater + s.other).toBe(s.sales);
  });
  it("older orders without a balance", () => {
    expect(salesSplit([o(500, "charge", { status: "charged" })])).toMatchObject({ unpaid: 500, paidLater: 0 });
    expect(salesSplit([o(500, "charge")])).toMatchObject({ unpaid: 0, paidLater: 500 });
  });
});
describe("paying an unpaid order", () => {
  it("cash, whole or part", () => {
    expect(payPlan({ due: 1000, amount: 1000, credit: 500, useCredit: false })).toEqual({ amount: 1000, used: 0, rest: 1000, left: 0, error: null });
    expect(payPlan({ due: 1000, amount: 300, credit: 0, useCredit: false })).toMatchObject({ rest: 300, left: 700, error: null });
  });
  it("credit first, then the rest", () => {
    expect(payPlan({ due: 1000, amount: 1000, credit: 400, useCredit: true })).toMatchObject({ used: 400, rest: 600, left: 0 });
    expect(payPlan({ due: 1000, amount: 300, credit: 400, useCredit: true })).toMatchObject({ used: 300, rest: 0, left: 700 });
  });
  it("refuses bad amounts", () => {
    expect(payPlan({ due: 1000, amount: 0, credit: 0, useCredit: false }).error).toMatch(/amount/);
    expect(payPlan({ due: 1000, amount: NaN, credit: 0, useCredit: false }).error).toMatch(/amount/);
    expect(payPlan({ due: 1000, amount: 1001, credit: 0, useCredit: false }).error).toMatch(/more than/);
  });
});
it("an order paid after it was charged can't be voided until its payment is reversed", () => {
  expect(voidBlock({ status: "paid", payment: { method: "charge" }, amountPaid: 500, items: [] })).toMatch(/Reverse/);
  expect(voidBlock({ status: "paid", payment: { method: "cash" }, amountPaid: 500, items: [] })).toBeNull();
});
