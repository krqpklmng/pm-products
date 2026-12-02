import { describe, expect, it } from "vitest";
import { coverageOf, lanesOf, minLabel, monthCells, overlapsOf, repeatDates, timeError, timeOptions, weekDates, type RosterShift } from "./roster";

const S = (o: Partial<RosterShift>): RosterShift => ({ id: "a", personId: "p1", personName: "P", personKind: "staff", date: "2026-12-09", from: 840, to: 1320, roleId: null, groupId: null, note: null, ...o });

describe("roster helpers", () => {
  it("minLabel", () => {
    expect(minLabel(390)).toBe("6:30 AM"); expect(minLabel(720)).toBe("12:00 PM"); expect(minLabel(0)).toBe("12:00 AM"); expect(minLabel(1320)).toBe("10:00 PM");
  });
  it("timeOptions steps by half hours, inclusive", () => expect(timeOptions(6, 8)).toEqual([360, 390, 420, 450, 480]));
  it("timeError", () => {
    expect(timeError(360, 360, 6, 22)).not.toBe("");
    expect(timeError(330, 420, 6, 22)).not.toBe("");
    expect(timeError(1260, 1350, 6, 22)).not.toBe("");
    expect(timeError(365, 420, 6, 22)).not.toBe("");
    expect(timeError(360, 1320, 6, 22)).toBe("");
  });
  it("repeatDates", () => {
    const d = repeatDates("2026-12-09", [1, 2, 3, 4], 4);
    expect(d.slice(0, 3)).toEqual(["2026-12-09", "2026-12-10", "2026-12-14"]);
    expect(d.at(-1)).toBe("2027-01-05");
    expect(d).toHaveLength(16);
    expect(repeatDates("2026-12-09", [], 4)).toEqual([]);
    expect(repeatDates("2026-12-09", [0, 1, 2, 3, 4, 5, 6], 99)).toHaveLength(84);
  });
  it("overlapsOf: same person only, ignores itself, touching is fine", () => {
    const all = [S({ id: "x" }), S({ id: "y", personId: "p2" })];
    expect(overlapsOf(all, { personId: "p1", date: "2026-12-09", from: 1080, to: 1170 }).map((s) => s.id)).toEqual(["x"]);
    expect(overlapsOf(all, { id: "x", personId: "p1", date: "2026-12-09", from: 1080, to: 1170 })).toEqual([]);
    expect(overlapsOf(all, { personId: "p1", date: "2026-12-09", from: 1320, to: 1380 })).toEqual([]);
  });
  it("weekDates and monthCells", () => {
    const w = weekDates("2026-12-09");
    expect(w[0]).toBe("2026-12-07"); expect(w[6]).toBe("2026-12-13");
    const m = monthCells("2026-12");
    expect(m.filter((x) => x === null)).toHaveLength(2); expect(m.filter(Boolean)).toHaveLength(31);
  });
  it("lanesOf stacks overlapping shifts and reuses a lane after one ends", () => {
    expect(lanesOf([{ from: 840, to: 1320 }, { from: 1080, to: 1290 }])).toEqual([0, 1]);
    expect(lanesOf([{ from: 360, to: 480 }, { from: 480, to: 600 }])).toEqual([0, 0]);
    expect(lanesOf([{ from: 1080, to: 1290 }, { from: 840, to: 1320 }])).toEqual([1, 0]);
    expect(lanesOf([])).toEqual([]);
  });
  it("coverageOf counts distinct people per half hour; zero is a gap", () => {
    const c = coverageOf([{ personId: "a", from: 360, to: 420 }, { personId: "b", from: 390, to: 450 }, { personId: "b", from: 390, to: 420 }], 6, 8);
    expect(c).toEqual([1, 2, 1, 0]);
    expect(coverageOf([], 6, 7)).toEqual([0, 0]);
  });
});
