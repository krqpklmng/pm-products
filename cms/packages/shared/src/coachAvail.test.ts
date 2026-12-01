import { describe, expect, it } from "vitest";
import { autoAcceptAt, hoursOn, rangesOn, isCoachOpen, nextOpen, rangeError, seriesSummary, splitSeries, type AvailSeries } from "./coachAvail";
import { coachKey } from "./bookings";

const A: AvailSeries = { id: "a", coachId: "m", name: "Weekday mornings", days: [1, 3, 5], ranges: [{ from: 6, to: 10 }, { from: 18, to: 20 }], autoAccept: true, start: "2026-12-07", end: "2027-02-28", color: "g", exceptions: {} };
const B: AvailSeries = { ...A, id: "b", name: null, days: [3, 6, 0], ranges: [{ from: 9, to: 12 }], autoAccept: false, start: "2026-12-01", end: null, exceptions: {} };

describe("coach availability", () => {
  it("summary: Dec 7–Feb 28 M/W/F 6h/day", () => expect(seriesSummary(A)).toEqual({ days: 36, hours: 216 }));
  it("not before start / after end / wrong weekday", () => {
    expect(hoursOn([A], "2026-12-02").size).toBe(0);
    expect(hoursOn([A], "2027-03-01").size).toBe(0);
    expect(hoursOn([A], "2026-12-08").size).toBe(0);
  });
  it("union of overlapping series; auto if any covering range is auto", () => {
    const h = hoursOn([A, B], "2026-12-09"); // Wed
    expect([...h.keys()].sort((x, y) => x - y)).toEqual([6, 7, 8, 9, 10, 11, 18, 19]);
    expect(h.get(9)!.auto).toBe(true);
    expect(h.get(10)!.auto).toBe(false);
  });
  it("exception ranges replace that series' day; off removes it", () => {
    const e: AvailSeries = { ...A, exceptions: { "2026-12-23": { ranges: [{ from: 8, to: 10 }], autoAccept: false }, "2026-12-25": { off: true } } };
    expect([...hoursOn([e], "2026-12-23").keys()]).toEqual([8, 9]);
    expect(hoursOn([e], "2026-12-23").get(8)!.auto).toBe(false);
    expect(hoursOn([e], "2026-12-25").size).toBe(0);
  });
  it("multi-hour must fit inside open hours", () => {
    expect(isCoachOpen([A], "2026-12-09", 8, 2)).toBe(true);
    expect(isCoachOpen([A], "2026-12-09", 9, 2)).toBe(false);
  });
  it("auto-accept only when every hour is auto", () => {
    expect(autoAcceptAt([A, B], "2026-12-09", 9, 1)).toBe(true);
    expect(autoAcceptAt([A, B], "2026-12-09", 9, 2)).toBe(false);
  });
  it("split ends old series the day before and moves later exceptions", () => {
    const s: AvailSeries = { ...A, exceptions: { "2026-12-09": { off: true }, "2026-12-23": { off: true } } };
    const [old, nu] = splitSeries(s, "2026-12-16", { ranges: [{ from: 7, to: 9 }] }, "n");
    expect(old).toMatchObject({ end: "2026-12-15", exceptions: { "2026-12-09": { off: true } } });
    expect(old.exceptions["2026-12-23"]).toBeUndefined();
    expect(nu).toMatchObject({ id: "n", start: "2026-12-16", end: "2027-02-28", ranges: [{ from: 7, to: 9 }], exceptions: { "2026-12-23": { off: true } } });
  });
  it("range errors", () => {
    expect(rangeError([{ from: 10, to: 6 }])).toMatch(/end time after/);
    expect(rangeError([{ from: 6, to: 10 }, { from: 9, to: 12 }])).toMatch(/overlap/);
    expect(rangeError([{ from: 6, to: 10 }])).toBe("");
  });
  it("next open skips booked coach-hours", () =>
    expect(nextOpen([A], new Set([coachKey("2026-12-09", 6, "m")]), "m", { date: "2026-12-09", hour: 0 }, 1, 30)).toEqual({ date: "2026-12-09", hour: 7 }));
  it("next open returns null when nothing in horizon", () =>
    expect(nextOpen([A], new Set(), "m", { date: "2027-03-01", hour: 0 }, 1, 30)).toBeNull());
  it("ranges on a date merge touching hours and split on auto change", () =>
    expect(rangesOn([A, B], "2026-12-09")).toEqual([{ from: 6, to: 10, auto: true }, { from: 10, to: 12, auto: false }, { from: 18, to: 20, auto: true }]));
});
