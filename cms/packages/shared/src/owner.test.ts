import { describe, expect, it } from "vitest";
import { emptyDay, MONTH_V, type DayBucket, type MonthSummary } from "./month";
import { cashierRows, compareRanges, loadSpan, MAX_CUSTOM_DAYS, ownerRange, pctChange, playersIn, profitOf, queueStats, rangeDays, storeRows, sumRange, winBack, type RangeTotals } from "./owner";
import type { OpReport } from "./openplayReport";

const TODAY = "2026-11-26";
const S = (month: string, days: Record<string, Partial<DayBucket>>, customers: MonthSummary["customers"] = {}): MonthSummary =>
  ({ v: MONTH_V, builtAt: 0, month, days: Object.fromEntries(Object.entries(days).map(([k, v]) => [k, { ...emptyDay(), ...v }])), customers, items: [], pairs: [], promos: [], byCashier: {}, names: {}, extras: [] });
const court = (n: number): Partial<DayBucket> => ({ inc: { ...emptyDay().inc, court: n } });

describe("ranges", () => {
  it("ownerRange presets", () => {
    expect(ownerRange("today", TODAY)).toEqual({ from: TODAY, to: TODAY });
    expect(ownerRange("week", TODAY)).toEqual({ from: "2026-11-23", to: TODAY });
    expect(ownerRange("month", TODAY)).toEqual({ from: "2026-11-01", to: TODAY });
    expect(ownerRange("last", TODAY)).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(ownerRange("90", TODAY).from).toBe("2026-08-29");
    expect(ownerRange("custom", TODAY, { from: "2026-12-01", to: "2025-01-01" })).toEqual({ from: TODAY, to: TODAY });
    const long = ownerRange("custom", TODAY, { from: "2024-01-01", to: TODAY });
    expect(rangeDays(long)).toBe(MAX_CUSTOM_DAYS);
    expect(long.to).toBe(TODAY);
  });
  it("loadSpan covers last year and the period before", () => {
    expect(loadSpan({ from: "2026-11-01", to: TODAY })).toEqual({ from: "2025-11-01", to: TODAY });
    const long = { from: "2025-11-26", to: TODAY };
    expect(loadSpan(long).from <= compareRanges(long).before.from).toBe(true);
  });
  it("compareRanges", () => {
    expect(compareRanges({ from: "2026-11-01", to: TODAY })).toEqual({ before: { from: "2026-10-06", to: "2026-10-31" }, lastYear: { from: "2025-11-01", to: "2025-11-26" } });
    expect(compareRanges({ from: "2028-02-29", to: "2028-02-29" }).lastYear).toEqual({ from: "2027-02-28", to: "2027-02-28" });
  });
});

describe("sumRange", () => {
  it("sumRange cuts a month at the range edges", () => {
    const months = { "2026-10": S("2026-10", { "01": court(1000), "15": court(1000), "31": court(1000) }), "2026-11": S("2026-11", { "01": court(500), "02": court(500), "03": court(9999) }) };
    const t = sumRange(months, { from: "2026-10-15", to: "2026-11-02" }, TODAY);
    expect(t.income).toBe(3000);
    expect(t.inc.court).toBe(3000);
    expect(t.days).toBe(19);
  });
  it("sumRange throws on a missing month", () => {
    expect(() => sumRange({}, { from: "2026-11-01", to: TODAY }, TODAY)).toThrow("Missing month 2026-11");
  });
  it("sumRange heat by weekday", () => {
    const open = Array(24).fill(0), booked = Array(24).fill(0); open[9] = 4; booked[9] = 1;
    const t = sumRange({ "2026-11": S("2026-11", { "02": { open, booked } }) }, { from: "2026-11-01", to: "2026-11-07" }, TODAY);
    expect(t.open[1]![9]).toBe(4);
    expect(t.booked[1]![9]).toBe(1);
    expect(t.openAll).toBe(4);
    expect(t.bookedAll).toBe(1);
  });
});

describe("profit", () => {
  const base = () => sumRange({ "2026-11": S("2026-11", { "01": { ...court(100000), cogs: 20000, exp: { Utilities: 30000 } } }) }, { from: "2026-11-01", to: "2026-11-15" }, TODAY);
  it("profitOf prorates monthly costs", () => {
    const p = profitOf(base(), {
      assets: [{ id: "a", name: "Courts", category: "Courts", cost: 360000, boughtOn: "2026-01-10", lifeMonths: 12 }],
      loans: [{ id: "l", lender: "Bank", principal: 1000000, ratePct: 12, startOn: "2026-10-05", termMonths: 12 }],
      taxes: [{ month: "2026-11", amount: 6000 }, { month: "2026-10", amount: 99999 }],
    }, { from: "2026-11-01", to: "2026-11-15" });
    expect(p).toEqual({ opCosts: 50000, ebitda: 50000, depreciation: 15000, interest: 5000, taxes: 3000, net: 27000, margin: 0.27 });
  });
  it("profitOf margin null with no income", () => {
    const t = sumRange({ "2026-11": S("2026-11", {}) }, { from: "2026-11-01", to: "2026-11-15" }, TODAY);
    expect(profitOf(t, { assets: [], loans: [], taxes: [] }, { from: "2026-11-01", to: "2026-11-15" }).margin).toBeNull();
  });
  it("pctChange is null against zero", () => {
    expect(pctChange(500, 0)).toBeNull();
    expect(pctChange(110, 100)).toBeCloseTo(0.1);
  });
});

describe("cards", () => {
  it("playersIn first and back", () => {
    const months = {
      "2026-06": S("2026-06", {}, { c1: { visits: [{ d: "2026-06-01", spend: 100 }], firstSeen: "2026-06-01", streams: [] } }),
      "2026-11": S("2026-11", {}, { c1: { visits: [{ d: "2026-11-05", spend: 200 }], firstSeen: "2026-11-05", streams: [] }, c2: { visits: [{ d: "2026-11-10", spend: 300 }], firstSeen: "2026-11-10", streams: [] } }),
    };
    const p = playersIn(months, { from: "2026-11-01", to: TODAY }, { from: "2025-11-01", to: TODAY });
    expect(p.first).toBe(1);
    expect(p.back).toBe(1);
    expect(p.top.map((x) => x.id)).toEqual(["c2", "c1"]);
  });
  it("cashierRows flags over 2x the average", () => {
    const st = (voids: number) => ({ sales: 0, orders: 0, voids, voidValue: 0, discounts: 0, discountValue: 0, refunds: 0, refundValue: 0 });
    const rows = (v: number[]) => cashierRows({ staff: Object.fromEntries(v.map((n, i) => [`c${i}`, st(n)])) } as unknown as RangeTotals);
    expect(rows([1, 1, 7]).find((r) => r.name === "c2")!.high.voids).toBe(true);
    expect(rows([2, 2, 5]).some((r) => r.high.voids)).toBe(false);
    expect(rows([9])[0]!.high.voids).toBe(false);
  });
  it("storeRows low, idle, best", () => {
    const s = storeRows([{ id: "A", name: "Balls", price: 1, stockQty: 6 }, { id: "B", name: "Cover", price: 1, stockQty: 4, lastCost: 600 }, { id: "C", name: "Water", price: 1, stockQty: null }],
      [{ status: "paid", items: [{ productId: "A", qty: 45 }] }, { status: "void", items: [{ productId: "B", qty: 3 }] }]);
    expect(s.low).toEqual([{ productId: "A", name: "Balls", left: 6, days: 4 }]);
    expect(s.idle).toEqual([{ productId: "B", name: "Cover", stockValue: 2400 }]);
    expect(s.best).toEqual([{ productId: "A", name: "Balls", qty: 45 }]);
  });
  it("storeRows counts only store items", () => {
    const s = storeRows([{ id: "cr", name: "Court Rental 1 hr", price: 1 }, { id: "w", name: "Water", price: 1 }],
      [{ status: "paid", items: [{ productId: "cr", name: "Court Rental 1 hr", qty: 9, booking: { kind: "court" } }, { productId: "w", name: "Water", qty: 2 }] }]);
    expect(s.best.map((x) => x.productId)).toEqual(["w"]);
  });
  it("winBack", () => {
    const L = winBack([
      { id: "m1", name: "Carlo", memberId: "M1", expiresOn: "2026-12-03", planName: "Gold" },
      { id: "m2", name: "Rina", memberId: "M2", expiresOn: "2027-05-01", planName: "Silver" },
      { id: "m3", name: "Ana", memberId: "M3", expiresOn: "2027-05-01" },
      { id: "x", name: "Walk", memberId: null, expiresOn: "2026-12-01" },
    ], { m2: "2026-10-31", m3: "2026-11-23" }, TODAY);
    expect(L).toEqual([{ id: "m2", name: "Rina", plan: "Silver", why: "away", date: "2026-10-31" }, { id: "m1", name: "Carlo", plan: "Gold", why: "expires", date: "2026-12-03" }]);
  });
  it("queueStats weighted wait", () => {
    const R = (n: number, wait: number) => ({ avgWaitMs: wait, checkedIn: n, players: Array.from({ length: n }, (_, i) => ({ person: `p${n}-${i}`, games: 2 })) }) as unknown as OpReport;
    const q = queueStats([R(10, 600_000), R(30, 1_200_000)], 7);
    expect(q.avgWaitMs).toBe(1_050_000);
    expect(q.playersPerSession).toBe(20);
    expect(q.gamesPerPlayerWeek).toBe(2);
    expect(queueStats([], 7)).toEqual({ avgWaitMs: null, gamesPerPlayerWeek: null, playersPerSession: null });
  });
});
