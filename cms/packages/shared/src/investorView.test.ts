import { describe, expect, it } from "vitest";
import { emptyDay, MONTH_V, type DayBucket, type MonthSummary } from "./month";
import { breakEven, cashRows, invLoadFrom, invRange, monthRows, outlook, ownershipRows, payback, perCourtHour, playerBase, risks, steadyIncome, type MonthRow } from "./investorView";
import { profitOf, sumRange } from "./owner";

const TODAY = "2026-11-26";
const NONE = { assets: [], loans: [], taxes: [] };
const S = (month: string, days: Record<string, Partial<DayBucket>>, customers: MonthSummary["customers"] = {}): MonthSummary =>
  ({ v: MONTH_V, builtAt: 0, month, days: Object.fromEntries(Object.entries(days).map(([k, v]) => [k, { ...emptyDay(), ...v }])), customers, items: [], pairs: [], promos: [], byCashier: {}, names: {}, extras: [] });
const inc = (x: Partial<DayBucket["inc"]>): Partial<DayBucket> => ({ inc: { ...emptyDay().inc, ...x } });
/** A month with `n` days of the same bucket. */
const fill = (ym: string, n: number, b: Partial<DayBucket>) => S(ym, Object.fromEntries(Array.from({ length: n }, (_, i) => [String(i + 1).padStart(2, "0"), b])));
const row = (ym: string, net: number): MonthRow => ({ ym, net } as MonthRow);

describe("ranges", () => {
  it("invRange whole months to today", () => {
    expect(invRange("3", TODAY, null)).toEqual({ from: "2026-09-01", to: TODAY });
    expect(invRange("12", TODAY, null)).toEqual({ from: "2025-12-01", to: TODAY });
    expect(invRange("open", TODAY, "2025-09-20")).toEqual({ from: "2025-09-20", to: TODAY });
    expect(invRange("open", TODAY, null)).toEqual({ from: "2025-12-01", to: TODAY });
  });
  it("invLoadFrom reaches a year before the range and the opening day", () => {
    expect(invLoadFrom({ from: "2026-09-01", to: TODAY }, TODAY, null)).toBe("2025-09-01");
    expect(invLoadFrom({ from: "2026-09-01", to: TODAY }, TODAY, "2024-03-10")).toBe("2024-03-10");
    expect(invLoadFrom({ from: "2026-09-01", to: TODAY }, TODAY, "2025-11-01")).toBe("2025-09-01");
  });
});

describe("monthRows", () => {
  it("cuts the first month at the range start and prorates its costs", () => {
    const months = { "2026-10": fill("2026-10", 31, inc({ court: 1000 })), "2026-11": fill("2026-11", 26, inc({ court: 500 })) };
    const asset = { id: "a", name: "x", category: "Courts", cost: 31 * 1000 * 12, boughtOn: "2025-01-15", lifeMonths: 12 }; // 31,000 a month through Jan 2026
    const R = monthRows(months, { from: "2026-10-16", to: TODAY }, TODAY, { ...NONE, assets: [{ ...asset, boughtOn: "2026-09-15" }] });
    expect(R.map((x) => x.ym)).toEqual(["2026-10", "2026-11"]);
    expect(R[0]!.income).toBe(16 * 1000);
    expect(R[0]!.depreciation).toBe(16000);
    expect(R[1]!.income).toBe(26 * 500);
  });
});

describe("payback", () => {
  it("projects from the last 6 closed months, ignoring this month", () => {
    const rows = [row("2026-04", -50000), ...["05", "06", "07", "08", "09", "10"].map((m) => row(`2026-${m}`, 100000)), row("2026-11", 999999)];
    const p = payback(rows, 3000000, TODAY);
    expect(p.earned).toBe(-50000 + 600000 + 999999);
    expect(p.avg6).toBe(100000);
    expect(p.by).toBe("2028-02"); // ceil((3,000,000 − 1,549,999) / 100,000) = 15 months after Nov 2026
    expect(p.done).toBe(false);
  });
  it("names the month it was paid back", () => {
    const p = payback([row("2026-09", 60), row("2026-10", 50), row("2026-11", 10)], 100, TODAY);
    expect(p).toMatchObject({ done: true, by: "2026-10", pct: 1.2 });
  });
  it("no projection while losing money or without capital", () => {
    expect(payback([row("2026-10", -10), row("2026-11", 5)], 100, TODAY).by).toBeNull();
    expect(payback([row("2026-10", 10)], 0, TODAY)).toMatchObject({ by: null, pct: null });
  });
});

describe("break-even and court-hour", () => {
  const months = { "2026-11": S("2026-11", { "02": { ...inc({ court: 40000, store: 10000 }), booked: [10, ...Array(23).fill(0)], open: [20, ...Array(23).fill(0)], exp: { Rent: 30000 } } }) };
  const r = { from: "2026-11-02", to: "2026-11-02" }, t = sumRange(months, r, TODAY), p = profitOf(t, NONE, r);
  it("breakEven", () => {
    // costs 30,000 − store 10,000 = 20,000 for courts; 4,000 per booked hour × 20 open hours → 25%
    expect(breakEven(t, p)).toEqual({ need: 0.25, now: 0.5, cushion: 0.25 });
  });
  it("perCourtHour", () => expect(perCourtHour(t, p)).toEqual({ earns: 2500, costs: 1500, keeps: 1000 }));
  it("breakEven needs court income", () => expect(breakEven(sumRange({ "2026-11": S("2026-11", {}) }, r, TODAY), p)).toBeNull());
});

describe("cashRows", () => {
  it("runs start to end, with payouts and assets bought after opening", () => {
    const months = { "2026-10": S("2026-10", { "05": { collected: { cash: 1000, gcash: 500, card: 0, credit: 9999, other: 0 }, exp: { Rent: 300 }, restock: 200 } }), "2026-11": S("2026-11", { "05": { collected: { cash: 800, gcash: 0, card: 0, credit: 0, other: 0 } } }) };
    const rows = monthRows(months, { from: "2026-10-01", to: TODAY }, TODAY, NONE);
    const assets = [{ id: "a", name: "lights", category: "Lights", cost: 400, boughtOn: "2026-11-10", lifeMonths: 12 }, { id: "b", name: "fit-out", category: "Building", cost: 9e9, boughtOn: "2026-10-01", lifeMonths: 12 }];
    expect(cashRows(rows, { "202610": 100 }, assets, "2026-10-01")).toEqual([
      { ym: "2026-10", start: 0, in: 1500, out: 600, end: 900, payouts: 100, bought: 0 },
      { ym: "2026-11", start: 900, in: 800, out: 400, end: 1300, payouts: 0, bought: 400 },
    ]);
  });
});

describe("outlook", () => {
  it("uses booked court income when it beats the pace", () => {
    const months = { "2026-09": fill("2026-09", 30, inc({ court: 700, store: 70 })), "2026-10": fill("2026-10", 31, inc({ court: 700, store: 70 })), "2026-11": fill("2026-11", 26, inc({ court: 700, store: 70 })) };
    const L = outlook(months, TODAY, { "2026-12": 100 }, 500);
    expect(L.map((x) => x.ym)).toEqual(["2026-12", "2027-01", "2027-02"]);
    // every week is the same, so no spread: Dec = max(50,000 booked, 21,700 pace) + 2,170 store
    expect(L[0]).toEqual({ ym: "2026-12", booked: 50000, low: 52170, high: 52170 });
    expect(L[1]!.low).toBe(31 * 770);
  });
});

describe("customers", () => {
  const v = (...d: string[]) => ({ visits: d.map((x) => ({ d: x, spend: 1000 })), firstSeen: d[0]!, streams: [] });
  it("steadyIncome counts membership and regulars' visits", () => {
    const months = { "2026-11": S("2026-11", { "20": inc({ mem: 5000, court: 6000 }) }, { reg: v("2026-11-01", "2026-11-05", "2026-11-10", "2026-11-20"), one: v("2026-11-20") }) };
    const r = { from: "2026-11-20", to: "2026-11-20" }, t = sumRange(months, r, TODAY);
    expect(steadyIncome(months, r, t)).toEqual({ steady: 6000, oneOff: 5000, share: 6000 / 11000 });
  });
  it("playerBase splits members and others, now and the 30 days before", () => {
    const months = { "2026-10": S("2026-10", {}, { m1: v("2026-10-20"), o1: v("2026-10-20") }), "2026-11": S("2026-11", {}, { m1: v("2026-11-20"), o2: v("2026-11-02") }) };
    expect(playerBase(months, [{ id: "m1", memberId: "PM-1" }, { id: "o1" }, { id: "o2" }], TODAY)).toEqual({ now: { members: 1, others: 1 }, before: { members: 1, others: 1 } });
  });
  it("risks: top 10 share, top coach, fastest-rising cost", () => {
    const cust = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`c${i}`, v("2026-11-20")]));
    const months = {
      "2026-05": S("2026-05", { "01": { exp: { Utilities: 100, Rent: 100 } } }), "2026-06": S("2026-06", {}), "2026-07": S("2026-07", {}),
      "2026-08": S("2026-08", { "01": { exp: { Utilities: 150, Rent: 110 } } }), "2026-09": S("2026-09", {}), "2026-10": S("2026-10", {}),
      "2026-11": S("2026-11", { "20": { ...inc({ court: 20000 }), coach: { Ben: { sessions: 3, income: 3000 }, Ria: { sessions: 1, income: 1000 } } } }, cust),
    };
    const r = { from: "2026-11-01", to: TODAY }, x = risks(months, r, sumRange(months, r, TODAY), TODAY);
    expect(x.top10).toBe(0.5);
    expect(x.topCoach).toEqual({ name: "Ben", share: 0.75 });
    expect(x.rising).toEqual({ cat: "Utilities", pct: 0.5 });
  });
  it("ownershipRows skips voided money", () => {
    const R = ownershipRows([{ id: "a", name: "Ana", share: 60 }, { id: "b", name: "Ben", share: 40 }, { id: "x", name: "Old", share: 0, active: false }],
      [{ investorId: "a", amount: 1000 }, { investorId: "a", amount: 500, status: "void" }, { investorId: "b", amount: 400 }],
      [{ lines: [{ investorId: "a", amount: 100 }, { investorId: "b", amount: 50 }] }, { status: "void", lines: [{ investorId: "a", amount: 999 }] }]);
    expect(R).toEqual([{ id: "a", name: "Ana", share: 60, isOwner: false, putIn: 1000, paidOut: 100, back: 0.1 }, { id: "b", name: "Ben", share: 40, isOwner: false, putIn: 400, paidOut: 50, back: 0.125 }]);
  });
});
