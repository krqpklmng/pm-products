import { describe, expect, it } from "vitest";
import { ALL_SRC, buildMonth, collectMonths, isCurrent, monthId, monthSources, monthsIn, MONTH_V, pickMonths, staleMonth, type MonthRaw, type MonthSummary } from "./month";
import { incomeBy } from "./analytics";
import { SCHEDULE0 } from "./bookings";

const NOW = Date.parse("2026-11-26T12:00:00+08:00");
const at = (d: string, h: number) => ({ toMillis: () => Date.parse(`${d}T${String(h).padStart(2, "0")}:15:00+08:00`) });
const order = (x: Record<string, unknown>) => ({
  status: "paid", dateKey: "20261005", subtotal: 10000, total: 10000, payment: { method: "cash" }, customerId: null, cashierId: "u1", cashierName: "Ana", createdAt: at("2026-10-05", 9),
  items: [{ name: "Iced Tea", productId: "it", categoryId: "drinks", qty: 1, lineTotal: 10000 }], ...x,
});
const raw = (x: Partial<MonthRaw>): MonthRaw => ({ month: "2026-10", orders: [], restocks: [], restocksAll: [], expenses: [], bookings: [], lost: [], opPaid: [], voucherUses: [], schedule: SCHEDULE0, courts: 2, shifts: [], groups: [], rate: 0, ...x });

describe("month helpers", () => {
  it("monthsIn spans a year end", () => expect(monthsIn("2026-11-20", "2027-01-03")).toEqual(["2026-11", "2026-12", "2027-01"]));
  it("monthId", () => expect(monthId("2026-10")).toBe("m_202610"));
  it("isCurrent compares the flag with the flag seen at build time, not the device clock", () => {
    expect(isCurrent({ v: MONTH_V - 1, flagAt: 0 }, null)).toBe(false);
    expect(isCurrent({ v: MONTH_V, flagAt: 200 }, { staleAt: 200 })).toBe(true);
    expect(isCurrent({ v: MONTH_V, flagAt: 200 }, { staleAt: 201 })).toBe(false);
    // a void that lands while the month is building: built later, but the flag is newer than the one it read
    expect(isCurrent({ v: MONTH_V, builtAt: 300, flagAt: 100 }, { staleAt: 200 })).toBe(false);
    expect(isCurrent({ v: MONTH_V, builtAt: 300 }, { staleAt: 200 })).toBe(false);
    expect(isCurrent({ v: MONTH_V, builtAt: 300 }, null)).toBe(true);
    expect(isCurrent(null, null)).toBe(false);
  });
  it("isCurrent rebuilds a month that skipped a source the venue now has", () => {
    expect(isCurrent({ v: MONTH_V, src: ["restocks"] }, null, ["restocks", "bookings"])).toBe(false);
    expect(isCurrent({ v: MONTH_V, src: ["restocks", "bookings"] }, null, ["restocks"])).toBe(true);
    expect(isCurrent({ v: MONTH_V }, null, ALL_SRC)).toBe(true);
  });
  it("staleMonth flags this month too, so work synced after the month closes still marks it", () => {
    expect(staleMonth("20261015")).toBe("2026-10");
    expect(staleMonth("20261103")).toBe("2026-11");
  });
  it("monthSources reads only what the venue's modules allow", () => {
    const st = (on: Record<string, "active" | "readonly">) => (m: string) => on[m] ?? "absent";
    expect(monthSources(st({ core: "active" }))).toEqual([]);
    expect(monthSources(st({ bookings: "readonly" }))).toEqual(["lost"]);
    expect(monthSources(st({ bookings: "active" }))).toEqual(["bookings", "lost"]);
    expect(monthSources(st({ openPlay: "readonly" }))).toEqual(["opPaid", "voucherUses"]);
    expect(monthSources(st({ inventory: "readonly", expenses: "readonly", vouchers: "active" }))).toEqual(["restocks", "expenses", "voucherUses"]);
    expect(monthSources(() => "active")).toEqual(ALL_SRC);
  });
});

describe("buildMonth", () => {
  it("buildMonth income matches incomeBy", () => {
    const os = [order({}), order({ total: 5000, subtotal: 5000, items: [{ name: "Court 1 rental", booking: { kind: "court" }, qty: 1, lineTotal: 5000 }] }), order({ status: "void", total: 99900 })];
    const s = buildMonth(raw({ orders: os }), NOW);
    expect(s.days["05"]!.inc).toEqual(incomeBy(os as never));
    expect(s.days["05"]!.orders).toBe(2);
    expect(s.days["05"]!.incHour[9]).toBe(15000);
    expect(s.v).toBe(MONTH_V);
    expect(s.flagAt).toBe(0);
    expect(s.src).toEqual(ALL_SRC);
    expect(buildMonth(raw({ flagAt: 500, src: ["lost"] }), NOW)).toMatchObject({ flagAt: 500, src: ["lost"] });
    expect(s.month).toBe("2026-10");
  });
  it("buildMonth collected by method", () => {
    const s = buildMonth(raw({ orders: [order({}), order({ payment: { method: "card" } }), order({ payment: { method: "gcash_maya", creditUsed: 4000 } })] }), NOW);
    expect(s.days["05"]!.collected).toEqual({ cash: 10000, gcash: 6000, card: 10000, credit: 4000, other: 0 });
  });
  it("buildMonth court hours", () => {
    const sch = { ...SCHEDULE0, open: 7, close: 9, once: [{ date: "2026-10-05", from: 8, to: 9, label: "Rain", reason: "rain" as const }] };
    const s = buildMonth(raw({ schedule: sch, bookings: [{ date: "2026-10-05", hour: 7, court: 1, status: "paid" }] }), NOW);
    const d = s.days["05"]!;
    expect(d.open[7]).toBe(2);
    expect(d.booked[7]).toBe(1);
    expect(d.open[8]).toBe(0);
    expect(d.closed.rain).toBe(2);
  });
  it("buildMonth event block is neither open nor closed", () => {
    const sch = { ...SCHEDULE0, open: 7, close: 8, once: [{ date: "2026-10-05", from: 7, to: 8, label: "Tournament", reason: "event" as const }] };
    const d = buildMonth(raw({ schedule: sch }), NOW).days["05"]!;
    expect(d.open[7]).toBe(0);
    expect(d.closed).toEqual({});
  });
  it("buildMonth counts no open hours after today", () => {
    const s = buildMonth(raw({ month: "2026-11", schedule: { ...SCHEDULE0, open: 7, close: 8 } }), NOW);
    expect(s.days["26"]!.open[7]).toBe(2);
    expect(s.days["27"]).toBeUndefined();
  });
  it("buildMonth lost and no-show", () => {
    const s = buildMonth(raw({
      lost: [{ kind: "cancelled", date: "2026-10-05", dateKey: "20261005", hour: 18, hours: 2, value: 100000 }, { kind: "turned_away", date: "2026-10-05", dateKey: "20261005", hour: 18, hours: 1, courts: 2, value: 100000 }],
      bookings: [{ date: "2026-10-05", hour: 7, court: 1, status: "paid", noShow: { by: "u1" } }],
    }), NOW);
    expect(s.days["05"]!.lost.cancelled).toEqual({ n: 1, hours: 2, value: 100000 });
    expect(s.days["05"]!.lost.turned_away).toEqual({ n: 1, hours: 2, value: 100000 });
    expect(s.days["05"]!.noShow).toBe(1);
  });
  it("buildMonth customers", () => {
    const s = buildMonth(raw({ orders: [order({ customerId: "c1", dateKey: "20261009" }), order({ customerId: "c1", dateKey: "20261003", total: 2500 }), order({ customerId: "c1", dateKey: "20261009", total: 500 })] }), NOW);
    expect(s.customers.c1).toEqual({ visits: [{ d: "2026-10-03", spend: 2500 }, { d: "2026-10-09", spend: 10500 }], firstSeen: "2026-10-03", streams: ["store"] });
  });
  it("buildMonth pairs", () => {
    const items = ["A", "B", "C"].map((n) => ({ name: n, productId: n, qty: 1, lineTotal: 1000 }));
    const s = buildMonth(raw({ orders: [order({ items, subtotal: 3000, total: 3000 })] }), NOW);
    expect(s.pairs).toEqual([{ a: "A", b: "B", n: 1 }, { a: "A", b: "C", n: 1 }, { a: "B", b: "C", n: 1 }]);
    expect(s.items.map((i) => i.productId)).toEqual(["A", "B", "C"]);
  });
  it("buildMonth byCashier voids and discounts", () => {
    const s = buildMonth(raw({ orders: [order({ status: "void", total: 7000 }), order({ discount: { type: "fixed", value: 1000, reason: "Senior" }, discountAmount: 1000, total: 9000 })] }), NOW);
    expect(s.byCashier.Ana).toEqual({ voids: 1, voidValue: 7000, discounts: 1, discountValue: 1000 });
    expect(s.promos).toEqual([{ name: "Senior", kind: "discount", uses: 1, value: 1000 }]);
  });
  it("buildMonth expenses, restocks and Open Play", () => {
    const s = buildMonth(raw({
      expenses: [{ dateKey: "20261005", category: "Utilities", amount: 3000, status: "paid" }, { dateKey: "20261005", category: "Utilities", amount: 999, status: "void" }],
      restocks: [{ dateKey: "20261005", date: "2026-10-05", total: 4000, status: "active", items: [] }],
      opPaid: [{ dateKey: "20261005", session: "am" }, { dateKey: "20261005", session: "am" }, { dateKey: "20261005", session: "pm" }],
    }), NOW);
    const d = s.days["05"]!;
    expect(d.exp).toEqual({ Utilities: 3000 });
    expect(d.restock).toBe(4000);
    expect(d.op).toEqual({ sessions: 2, players: 3 });
  });
});

describe("buildMonth v2", () => {
  it("isCurrent rebuilds a v1 summary", () => expect(isCurrent({ v: 1, builtAt: 1 }, null)).toBe(false));
  it("buildMonth visits counts customer and Open Play orders", () => {
    const s = buildMonth(raw({ orders: [order({ customerId: "c1" }), order({ openPlay: { key: "k" } }), order({}), order({ status: "void", customerId: "c2" })] }), NOW);
    expect(s.days["05"]!.visits).toBe(2);
  });
  it("buildMonth closedHour", () => {
    const sch = { ...SCHEDULE0, open: 7, close: 9, once: [{ date: "2026-10-05", from: 8, to: 9, label: "Rain", reason: "rain" as const }] };
    const d = buildMonth(raw({ schedule: sch }), NOW).days["05"]!;
    expect(d.closedHour[8]).toBe(2);
    expect(d.closedHour[7]).toBe(0);
    expect(d.open[8]).toBe(0);
  });
  it("buildMonth late and full", () => {
    const L = (x: object) => ({ date: "2026-10-05", dateKey: "20261005", hour: 18, hours: 1, value: 0, ...x });
    const d = buildMonth(raw({ lost: [L({ kind: "cancelled", leadHours: 5, hours: 2, value: 100000 }), L({ kind: "cancelled", leadHours: 30, value: 7 }),
      L({ kind: "turned_away", courts: 2, value: 80000 }), L({ kind: "declined", reason: "Courts full", value: 40000 }), L({ kind: "declined", reason: "Bad time", value: 1 })] }), NOW).days["05"]!;
    expect(d.late).toEqual({ n: 1, hours: 2, value: 100000 });
    expect(d.full).toEqual({ n: 2, value: 120000 });
  });
  it("buildMonth noShowValue", () => {
    const B = (h: number) => ({ date: "2026-10-05", hour: h, court: 1, status: "paid", noShow: { by: "u" } });
    expect(buildMonth(raw({ rate: 50000, bookings: [B(7), B(8), B(9)] }), NOW).days["05"]!.noShowValue).toBe(150000);
  });
  it("buildMonth staff sales, voids, refunds", () => {
    const s = buildMonth(raw({
      shifts: [{ id: "sA", closedAt: 1000 }, { id: "sJ", closedAt: 1000 }],
      orders: [order({ total: 100000, subtotal: 100000, shiftId: "sA" }), order({ total: 50000, subtotal: 50000, shiftId: "sA" }), order({ status: "void", total: 3000, shiftId: "sA", voidedAt: 500 }),
        order({ status: "void", total: 7000, shiftId: "sJ", voidedAt: 2000, cashierName: "Jun", cashierId: "u2" })],
    }), NOW).days["05"]!;
    expect(s.staff.Ana).toMatchObject({ sales: 150000, orders: 2, voids: 1, refunds: 0 });
    expect(s.staff.Jun).toMatchObject({ voids: 1, voidValue: 7000, refunds: 1, refundValue: 7000 });
  });
  it("buildMonth coach income", () => {
    const o = order({ subtotal: 200000, total: 100000, items: [{ name: "Private lesson", qty: 2, lineTotal: 200000, modifiers: [{ groupId: "g1", optionId: "ben", name: "Ben" }] }] });
    const d = buildMonth(raw({ groups: [{ id: "g1", name: "Coach" }], orders: [o] }), NOW).days["05"]!;
    expect(d.coach).toEqual({ Ben: { sessions: 2, income: 100000 } });
  });
});

describe("buildMonth v3", () => {
  it("isCurrent rebuilds a v2 summary", () => expect(isCurrent({ v: 2, builtAt: 1 }, null)).toBe(false));
  it("buildMonth items by day", () => {
    const s = buildMonth(raw({ orders: [order({ items: [{ name: "Iced Tea", productId: "it", qty: 2, lineTotal: 12000 }], subtotal: 12000, total: 6000 }), order({ dateKey: "20261006" })] }), NOW);
    expect(s.days["05"]!.items).toEqual({ it: { q: 2, s: 6000 } });
    expect(s.days["06"]!.items).toEqual({ it: { q: 1, s: 10000 } });
    expect(s.names.it).toBe("Iced Tea");
  });
  it("buildMonth attach: same order or same customer that day", () => {
    const court = { name: "Court Rental 1 hr", productId: "cr", qty: 1, lineTotal: 50000 }, tea = { name: "Iced Tea", productId: "it", qty: 1, lineTotal: 6000 };
    const s = buildMonth(raw({ orders: [
      order({ items: [court, tea], subtotal: 56000, total: 56000 }),          // same order
      order({ items: [court], customerId: "c1" }), order({ items: [tea], customerId: "c1" }), // same customer, same day
      order({ items: [court], customerId: "c2" }),                            // court only
      order({ items: [court], customerId: "c3" }), order({ items: [tea], customerId: "c3", dateKey: "20261006" }), // next day: not counted
    ] }), NOW);
    expect(s.days["05"]!.attach).toEqual({ court: 4, withStore: 2 });
    expect(s.extras).toEqual([{ a: "Court Rental 1 hr", b: "Iced Tea", n: 2 }]);
  });
  it("buildMonth promo uses by day and hour", () => {
    const s = buildMonth(raw({
      orders: [order({ discount: { reason: "Senior" }, discountAmount: 1000, total: 9000, createdAt: at("2026-10-05", 18) })],
      voucherUses: [{ dateKey: "20261005", code: "LADIES-01", value: 15000, createdAt: at("2026-10-05", 19).toMillis() }],
    }), NOW);
    expect(s.days["05"]!.promo).toEqual({ "d:Senior": { uses: 1, value: 1000, hours: [18] }, "v:LADIES": { uses: 1, value: 15000, hours: [19] } });
  });
});

describe("loading months", () => {
  const S = (v = MONTH_V, builtAt = 100) => ({ v, builtAt } as MonthSummary);
  it("current month is always live", () => {
    expect(pickMonths(["2026-10", "2026-11"], { "2026-10": S(), "2026-11": S() }, {}, "2026-11")).toEqual({ use: ["2026-10"], rebuild: [], live: "2026-11" });
  });
  it("stale or missing closed months are rebuilt", () => {
    expect(pickMonths(["2026-08", "2026-09", "2026-10"], { "2026-08": S(), "2026-09": null, "2026-10": S() }, { "2026-10": { staleAt: 200 } }, "2026-11"))
      .toEqual({ use: ["2026-08"], rebuild: ["2026-09", "2026-10"], live: null });
  });
  it("loadMonths rejects when a month fails", async () => {
    await expect(collectMonths(["2026-09", "2026-10"], (ym) => (ym === "2026-10" ? Promise.reject(new Error("offline")) : Promise.resolve(S())))).rejects.toThrow("offline");
    await expect(collectMonths(["2026-09"], () => Promise.resolve(S()))).resolves.toEqual({ "2026-09": S() });
  });
});
