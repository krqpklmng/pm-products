import { describe, expect, it } from "vitest";
import { emptyDay, MONTH_V, type DayBucket, type MonthSummary } from "./month";
import { attach, churnRisk, cohorts, dataHealth, demand, growthLoadFrom, growthRange, idleGaps, itemTotals, journey, paceText, priceChanges, promoReturns, pvm, rfm, sources, unusualDays } from "./growth";
import { sumRange } from "./owner";

const TODAY = "2026-11-26";
const S = (month: string, days: Record<string, Partial<DayBucket>> = {}, customers: MonthSummary["customers"] = {}, x: Partial<MonthSummary> = {}): MonthSummary =>
  ({ v: MONTH_V, builtAt: 0, month, days: Object.fromEntries(Object.entries(days).map(([k, v]) => [k, { ...emptyDay(), ...v }])), customers, items: [], pairs: [], promos: [], byCashier: {}, names: {}, extras: [], ...x });
const inc = (x: Partial<DayBucket["inc"]>): Partial<DayBucket> => ({ inc: { ...emptyDay().inc, ...x } });
const C = (dates: string[], streams: string[] = [], spend = 1000) => ({ visits: dates.map((d) => ({ d, spend })), firstSeen: dates[0]!, streams: streams as never });
/** Months Jan 2025 – Nov 2026, empty. */
const blank = () => Object.fromEntries(Array.from({ length: 23 }, (_, i) => { const y = 2025 + Math.floor(i / 12), m = String((i % 12) + 1).padStart(2, "0"); return [`${y}-${m}`, S(`${y}-${m}`)]; }));

describe("ranges", () => {
  it("growthRange", () => {
    expect(growthRange("90", TODAY)).toEqual({ from: "2026-08-29", to: TODAY });
    expect(growthRange("30", TODAY).from).toBe("2026-10-28");
    expect(growthRange("custom", TODAY, { from: "2026-11-01", to: "2027-01-01" })).toEqual({ from: "2026-11-01", to: TODAY });
  });
  it("growthLoadFrom covers first-timers and the oldest cohort", () => {
    expect(growthLoadFrom({ from: "2026-10-28", to: TODAY }, TODAY)).toBe("2025-06-01");
    expect(growthLoadFrom({ from: "2025-11-27", to: TODAY }, TODAY)).toBe("2024-11-27");
  });
});

describe("why income changed", () => {
  it("pvm parts add up to the change", () => {
    const before = { a: { q: 10, s: 1000 }, b: { q: 5, s: 1000 }, gone: { q: 2, s: 300 } }, after = { a: { q: 12, s: 1440 }, b: { q: 5, s: 1000 }, fresh: { q: 1, s: 500 } };
    const p = pvm(before, after, 2600, 3200);
    expect(p.volume).toBe(Math.round(2300 / 17));  // 17 → 18 items at the old average price
    expect(p.price).toBe(20 * 12);                 // a ₱100 → ₱120 on 12 sold
    expect(p.mix).toBe(600 - 135 - 240);           // more of the pricier items
    expect(p.before + p.volume + p.price + p.mix).toBe(p.after);
  });
  it("itemTotals sums day items in range", () => {
    const m = { "2026-11": S("2026-11", { "01": { items: { a: { q: 1, s: 10 } } }, "02": { items: { a: { q: 2, s: 20 } } }, "03": { items: { a: { q: 9, s: 90 } } } }) };
    expect(itemTotals(m, { from: "2026-11-01", to: "2026-11-02" }, TODAY)).toEqual({ a: { q: 3, s: 30 } });
  });
  it("dataHealth is the share of income with a customer", () => {
    const m = { "2026-11": S("2026-11", { "02": inc({ court: 4000 }) }, { c1: C(["2026-11-02"]) }) }, r = { from: "2026-11-01", to: TODAY };
    expect(dataHealth(m, r, sumRange(m, r, TODAY))).toBe(0.25);
  });
});

describe("customer groups", () => {
  it("rfm: gone and slipping come before loyal", () => {
    const m = blank();
    // five customers so quintiles spread one each
    m["2026-11"] = S("2026-11", {}, {
      champ: C(["2026-11-15", "2026-11-17", "2026-11-19", "2026-11-21", "2026-11-23", "2026-11-25"], [], 5000),
      late: C(["2026-11-01"], [], 100),
      fresh: C(["2026-11-10", "2026-11-12"], [], 200),
    });
    m["2026-08"] = S("2026-08", {}, { gone: C(["2026-08-01", "2026-08-02", "2026-08-03", "2026-08-04", "2026-08-05"], [], 9000) });
    m["2026-10"] = S("2026-10", {}, { slip: C(["2026-10-01", "2026-10-08", "2026-10-15", "2026-10-22"], [], 3000) });
    const g = rfm(m, TODAY);
    expect(g.gone.ids).toEqual(["gone"]);
    expect(g.slipping.ids).toEqual(["slip"]);
    expect(g.champions.ids).toEqual(["champ"]);
    expect(g.promising.ids).toEqual(["fresh"]);
    expect(g.other.ids).toEqual(["late"]);
  });
});

describe("cohorts and journey", () => {
  it("cohorts count a gap month as away, and future months as null", () => {
    const m = blank();
    m["2026-06"] = S("2026-06", {}, { a: C(["2026-06-02"]), b: C(["2026-06-03"]) });
    m["2026-08"] = S("2026-08", {}, { a: C(["2026-08-01"]) });   // a skips July, back in August
    m["2026-11"] = S("2026-11", {}, { n: C(["2026-11-03"]) });
    const L = cohorts(m, TODAY);
    expect(L.map((x) => x.ym)).toEqual(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
    expect(L[0]).toEqual({ ym: "2026-06", size: 2, ret: [0, 0.5, 0, 0, 0, null] });
    expect(L[5]!.ret).toEqual([null, null, null, null, null, null]);
    expect(L[1]!.size).toBe(0);
  });
  it("journey counts first-timers and names the biggest drop", () => {
    const m = blank();
    m["2026-10"] = S("2026-10", {}, { old: C(["2026-10-01"], ["court"]) });
    m["2026-11"] = S("2026-11", {}, { old: C(["2026-11-05"], ["court"]), a: C(["2026-11-02"], ["op", "court"]), b: C(["2026-11-03"], ["op"]), c: C(["2026-11-04"], ["op"]), d: C(["2026-11-04"], ["store"]) });
    const j = journey(m, { from: "2026-11-01", to: TODAY }, { from: "2025-11-01", to: TODAY });
    expect(j).toMatchObject({ first: 4, op: 3, court: 1, mem: 0 });
    expect(j.drop).toEqual({ text: "Booking → membership", tip: "Pitch membership to players who book often." });
  });
});

describe("likely to stop coming", () => {
  it("over twice the usual gap, 4+ visits, under 90 days", () => {
    const m = blank();
    m["2026-10"] = S("2026-10", {}, {
      weekly: C(["2026-10-01", "2026-10-08", "2026-10-15", "2026-10-22"]),          // gap 7, 35 days since → flagged
      ok: C(["2026-10-01", "2026-10-11", "2026-10-21", "2026-10-31"]),              // usual gap 10, back on Nov 20 → fine
      few: C(["2026-10-01", "2026-10-02", "2026-10-03"]),                            // 3 visits only
    });
    m["2026-11"] = S("2026-11", {}, { ok: C(["2026-11-20"]) });
    expect(churnRisk(m, TODAY).map((x) => x.id)).toEqual(["weekly"]);
    expect(churnRisk(m, TODAY)[0]).toMatchObject({ usual: 7, since: 35, visits: 4 });
    expect(paceText(7)).toBe("was weekly");
    expect(paceText(2)).toBe("was 4× a week");
    expect(paceText(5.5)).toBe("was weekly");
    expect(paceText(14)).toBe("was every 14 days");
  });
});

describe("promos, prices, extras", () => {
  const hours = (h: number, v: number) => { const a = Array(24).fill(0); a[h] = v; return a; };
  it("promoReturns compares the promo's hours with the same weekday hours before", () => {
    // Nov 24 is a Tuesday; the four Tuesdays before earned 1,000 at 6 PM, the promo day 3,000
    const days: Record<string, Partial<DayBucket>> = { "24": { incHour: hours(18, 3000), promo: { "v:LADIES": { uses: 4, value: 800, hours: [18] } } }, "17": { incHour: hours(18, 1000) }, "10": { incHour: hours(18, 1000) }, "03": { incHour: hours(18, 1000) } };
    const m = { "2026-10": S("2026-10", { "27": { incHour: hours(18, 1000) } }), "2026-11": S("2026-11", days) };
    expect(promoReturns(m, { from: "2026-11-24", to: "2026-11-24" }, TODAY)).toEqual([{ name: "LADIES", kind: "voucher", uses: 4, cost: 800, extra: 2000, ret: 2.5 }]);
  });
  it("priceChanges compares per-day qty and income", () => {
    const m: Record<string, MonthSummary> = { "2026-10": S("2026-10"), "2026-11": S("2026-11") };
    for (let d = 1; d <= 31; d++) m["2026-10"]!.days[String(d).padStart(2, "0")] = { ...emptyDay(), items: { it: { q: 2, s: 11000 } } };
    for (let d = 1; d <= 26; d++) m["2026-11"]!.days[String(d).padStart(2, "0")] = { ...emptyDay(), items: { it: { q: 1, s: 6000 } } };
    const [x] = priceChanges([{ productId: "it", name: "Iced Tea", from: 5500, to: 6000, date: "2026-11-01" }], m, TODAY);
    expect(x).toMatchObject({ name: "Iced Tea", days: 26, qtyPct: -0.5 });
    expect(x!.incPct).toBeCloseTo(6000 / 11000 - 1);
  });
  it("attach rate and pairs", () => {
    const m = { "2026-11": S("2026-11", { "02": { attach: { court: 4, withStore: 1 } } }, {}, { extras: [{ a: "Court", b: "Water", n: 3 }] }) };
    expect(attach(m, { from: "2026-11-01", to: TODAY }, TODAY)).toEqual({ court: 4, withStore: 1, rate: 0.25, top: [{ a: "Court", b: "Water", n: 3 }] });
  });
});

describe("sources and unusual days", () => {
  it("sources splits new customers and prices them", () => {
    const m = blank();
    m["2026-11"] = S("2026-11", {}, { a: C(["2026-11-02"]), b: C(["2026-11-03"]), c: C(["2026-11-04"]) });
    const s = sources(m, { from: "2026-11-01", to: TODAY }, { from: "2025-11-01", to: TODAY }, TODAY, [{ id: "a", source: "Friend" }, { id: "b", source: "Friend" }, { id: "c" }], 30000, "2025-01-01");
    expect(s.by).toEqual([{ source: "Friend", n: 2 }, { source: "Not asked", n: 1 }]);
    expect(s.costToWin).toBe(10000);
    expect(s.yearValue).toBeNull(); // seen under 30 days
  });
  it("unusualDays flags 40% off the same weekday and names a rain block", () => {
    const days: Record<string, Partial<DayBucket>> = {};
    for (let d = 1; d <= 25; d++) days[String(d).padStart(2, "0")] = inc({ court: 10000 });
    days["19"] = { ...inc({ court: 5000 }), closed: { rain: 8 } };
    days["20"] = inc({ court: 6500 });
    const oct: Record<string, Partial<DayBucket>> = {};
    for (let d = 1; d <= 31; d++) oct[String(d).padStart(2, "0")] = inc({ court: 10000 });
    const m = { "2026-09": S("2026-09", Object.fromEntries(Array.from({ length: 30 }, (_, i) => [String(i + 1).padStart(2, "0"), inc({ court: 10000 })]))), "2026-10": S("2026-10", oct), "2026-11": S("2026-11", days) };
    const L = unusualDays(m, { from: "2026-11-01", to: TODAY }, TODAY);
    expect(L).toEqual([{ date: "2026-11-19", income: 5000, usual: 10000, dev: -0.5, cause: "rain block, 8 court-hours" }]);
  });
});

describe("demand and idle gaps", () => {
  const now = Date.parse("2026-11-26T09:00:00+08:00");
  const b = (date: string, hour: number, createdAt: number | null, court = 1) => ({ date, hour, court, status: "paid", createdAt });
  it("demand adds what was booked after the same lead time on past weeks", () => {
    // Dec 1 (lead = Dec 1 00:00 − now); the 4 Tuesdays before each had 2 bookings made later than that lead
    const past = ["2026-11-24", "2026-11-17", "2026-11-10", "2026-11-03"].flatMap((d) => [b(d, 9, Date.parse(`${d}T08:00:00+08:00`)), b(d, 10, Date.parse(`${d}T08:00:00+08:00`)), b(d, 11, null)]);
    const L = demand([...past, b("2026-12-01", 9, now)], TODAY, now);
    expect(L[5]).toEqual({ date: "2026-12-01", booked: 1, expected: 3 });
  });
  it("idleGaps counts one-hour holes between bookings", () => {
    const B = [b("2026-11-20", 8, null), b("2026-11-20", 10, null), b("2026-11-20", 12, null), b("2026-11-21", 8, null), b("2026-11-21", 10, null)];
    expect(idleGaps(B, [7, 8, 9, 10, 11, 12, 13], 1, "2026-11-20", TODAY, () => false)).toBe(3);
    expect(idleGaps(B, [7, 8, 9, 10, 11, 12, 13], 1, "2026-11-20", TODAY, (d, h) => d === "2026-11-21" && h === 9)).toBe(2);
  });
});
