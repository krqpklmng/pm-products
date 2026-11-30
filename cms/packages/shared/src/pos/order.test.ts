import { describe, expect, it } from "vitest";
import { buildOrder, orderNumber } from "./order";
import { shiftTotals } from "./shift";
import { mkLine, overridePrice } from "./cart";

const water = { id: "w", name: "Water", categoryId: "d", price: 2500, trackStock: true };
describe("orderNumber", () => {
  it("is unique per device and padded", () => {
    expect(orderNumber("20261123", "A1B2", 7)).toBe("20261123-A1B2-0007");
    expect(orderNumber("20261123", "C3D4", 7)).not.toBe(orderNumber("20261123", "A1B2", 7));
  });
});

describe("buildOrder (V1 document shape)", () => {
  const items = [{ ...mkLine(water, [], null), qty: 4 }];
  it("cash with discount and change", () => {
    const o = buildOrder({ items, discount: { type: "percent", value: 20, reason: "Senior/PWD 20%" }, method: "cash", received: 10000, referenceNo: null,
      cashierId: "u1", cashierName: "Ana", shiftId: "s1", orderNo: "20261123-A1B2-0001", dateKey: "20261123", customerName: "Juan" });
    expect(o).toMatchObject({
      orderNo: "20261123-A1B2-0001", status: "paid", customerId: null, customerName: "Juan", memberId: null, creditOverride: null,
      subtotal: 10000, discount: { type: "percent", value: 20, reason: "Senior/PWD 20%" }, discountAmount: 2000, total: 8000, amountPaid: 8000, balanceDue: 0,
      payment: { method: "cash", amountDue: 8000, amountReceived: 10000, change: 2000, referenceNo: null, confirmedBy: "u1" },
      cashierId: "u1", cashierName: "Ana", shiftId: "s1", dateKey: "20261123",
    });
    expect(o.items[0]).toMatchObject({ productId: "w", qty: 4, lineTotal: 10000 });
    expect(o.items[0]).not.toHaveProperty("track");
  });
  it("GCash requires a reference and has no change", () => {
    expect(() => buildOrder({ items, discount: null, method: "gcash_maya", received: 10000, referenceNo: "  ", cashierId: "u", cashierName: null, shiftId: "s", orderNo: "x", dateKey: "d", customerName: null })).toThrow(/reference/i);
    const o = buildOrder({ items, discount: null, method: "gcash_maya", received: 10000, referenceNo: "1234 567", cashierId: "u", cashierName: null, shiftId: "s", orderNo: "x", dateKey: "d", customerName: "" });
    expect(o.payment).toMatchObject({ method: "gcash_maya", change: 0, referenceNo: "1234 567", amountReceived: 10000 });
    expect(o.customerName).toBeNull();
  });
  it("rejects short cash and empty carts", () => {
    expect(() => buildOrder({ items, discount: null, method: "cash", received: 100, referenceNo: null, cashierId: "u", cashierName: null, shiftId: "s", orderNo: "x", dateKey: "d", customerName: null })).toThrow(/short/i);
    expect(() => buildOrder({ items: [], discount: null, method: "cash", received: 0, referenceNo: null, cashierId: "u", cashierName: null, shiftId: "s", orderNo: "x", dateKey: "d", customerName: null })).toThrow(/empty/i);
  });
  it("keeps override info on lines", () => {
    const o = buildOrder({ items: [overridePrice(mkLine(water, [], null), 0, "Spilled", "t")], discount: null, method: "cash", received: 0, referenceNo: null, cashierId: "u", cashierName: null, shiftId: "s", orderNo: "x", dateKey: "d", customerName: null });
    expect(o.total).toBe(0);
    expect(o.items[0]).toMatchObject({ origPrice: 2500, ov: { reason: "Spilled" } });
  });
});

describe("shiftTotals (V1 Z-report math)", () => {
  it("sums by method, skips voids, expected = opening + cash in − cash out", () => {
    const orders = [
      { status: "paid", total: 8000, discountAmount: 2000, payment: { method: "cash" } },
      { status: "paid", total: 5000, discountAmount: 0, payment: { method: "gcash_maya" } },
      { status: "void", total: 9999, discountAmount: 0, payment: { method: "cash" } },
    ];
    const r = shiftTotals(100000, orders);
    expect(r.totals).toMatchObject({ ordersCount: 2, cashSales: 8000, gcashMayaSales: 5000, chargedSales: 0, discountsTotal: 2000, voidsCount: 1, cashPayouts: 0 });
    expect(r.expected).toBe(108000);
    expect(shiftTotals(0, orders, { settlements: [{ method: "cash", amount: 300 }], reversals: [{ method: "cash", amount: 100 }], cashPayouts: 50 }).expected).toBe(8150);
  });
});

import { voidBlock } from "./order";
describe("voidBlock (orders V2 can't fully undo yet)", () => {
  const base = { status: "paid", payment: { method: "cash" }, items: [{ name: "Water" }] };
  it("allows plain and charge orders", () => {
    expect(voidBlock(base)).toBeNull();
    expect(voidBlock({ ...base, status: "charged", payment: { method: "charge" }, amountPaid: 0 })).toBeNull();
  });
  it("blocks orders with Open Play, bookings, memberships, credit, or charge payments already made", () => {
    expect(voidBlock({ ...base, openPlay: { key: "x" } })).toBeNull(); // Open Play undo exists since Phase 4
    expect(voidBlock({ ...base, openPlay: { key: "x" }, slotCancelled: { amount: 100 } })).toMatch(/cancelled/);
    expect(voidBlock({ ...base, items: [{ name: "Court", booking: { date: "d" } }] })).toBeNull(); // slots are freed on void since Phase 5
    expect(voidBlock({ ...base, items: [{ name: "Plan", plan: { id: "p" } }] })).toBeNull(); // membership undo exists since Phase 3
    expect(voidBlock({ ...base, payment: { method: "credit" } })).toBeNull(); // credit is given back on void
    expect(voidBlock({ ...base, status: "charged", payment: { method: "charge" }, amountPaid: 100 })).toMatch(/payments/);
    expect(voidBlock({ ...base, status: "void" })).toMatch(/already/);
  });
});

describe("buildOrder: charge to account (V1 shape)", () => {
  const items = [{ ...mkLine(water, [], null), qty: 2 }];
  it("is unpaid with the whole total due, linked to the customer", () => {
    const ov = { by: "daily-pin", cashier: "u", reason: "Regular", at: "t", overLimitBy: 500, limitAtTime: 1000, balanceBefore: 1000 };
    const o = buildOrder({ items, discount: null, method: "charge", received: 0, referenceNo: null, cashierId: "u", cashierName: null, shiftId: "s", orderNo: "x", dateKey: "d",
      customerName: "Juan", customerId: "c1", creditOverride: ov, memberId: "PM-00001" });
    expect(o).toMatchObject({ status: "charged", customerId: "c1", customerName: "Juan", amountPaid: 0, balanceDue: 5000, total: 5000, creditOverride: ov, memberId: "PM-00001",
      payment: { method: "charge", amountDue: 5000, amountReceived: 0, change: 0, referenceNo: null } });
  });
  it("needs a customer account", () => {
    expect(() => buildOrder({ items, discount: null, method: "charge", received: 0, referenceNo: null, cashierId: "u", cashierName: null, shiftId: "s", orderNo: "x", dateKey: "d", customerName: "Juan" })).toThrow(/account/i);
  });
});

describe("buildOrder: Open Play methods", () => {
  const items = [{ ...mkLine(water, [], null), qty: 1 }];
  const base = { items, discount: null, referenceNo: null, cashierId: "u1", cashierName: "Ana", shiftId: "s1", orderNo: "n", dateKey: "d", customerName: "Juan", customerId: "c1" };
  it("free pass: 100% off, nothing received", () => {
    const o = buildOrder({ ...base, method: "voucher", received: 0, discount: { type: "percent", value: 100, reason: "Free pass" } });
    expect(o).toMatchObject({ status: "paid", total: 0, amountPaid: 0, payment: { method: "voucher", amountReceived: 0, change: 0 } });
  });
  it("credit: paid from account credit, needs an account", () => {
    const o = buildOrder({ ...base, method: "credit", received: 2500 });
    expect(o).toMatchObject({ status: "paid", payment: { method: "credit", amountReceived: o.total, change: 0 } });
    expect(() => buildOrder({ ...base, customerId: null, method: "credit", received: 0 })).toThrow(/account/);
  });
});
