import { describe, expect, it } from "vitest";
import type { RosterShift, RunLine, TimeEntry } from "@pm/shared";
import { PH_MULT } from "@pm/shared";
import { PH_HOLIDAYS } from "@pm/shared";
import { entriesFromRoster, finalizeWrites, withDefaultHolidays } from "./payrollPure";

describe("withDefaultHolidays", () => {
  const years = new Set(Object.keys(PH_HOLIDAYS).map((d) => d.slice(0, 4)));
  it("fills every PH year when nothing is stored", () => {
    const r = withDefaultHolidays({ holidays: {}, holidayNames: {} });
    expect(Object.keys(r.holidays)).toEqual(Object.keys(PH_HOLIDAYS));
    expect(r.holidayNames["2026-01-01"]).toBe(PH_HOLIDAYS["2026-01-01"]!.name);
  });
  it("keeps a stored year as is and adds the missing years", () => {
    const r = withDefaultHolidays({ holidays: { "2026-01-01": "special" }, holidayNames: { "2026-01-01": "Mine" } });
    expect(r.holidays["2026-01-01"]).toBe("special");
    expect(Object.keys(r.holidays).filter((d) => d.startsWith("2026"))).toEqual(["2026-01-01"]);
    if (years.has("2027")) expect(Object.keys(r.holidays).some((d) => d.startsWith("2027"))).toBe(true);
  });
});

const shift = (o: Partial<RosterShift> = {}): RosterShift => ({ id: "s1", personId: "p1", personName: "Ana", personKind: "staff", date: "2026-03-02", from: 480, to: 1020, roleId: null, groupId: null, note: null, ...o });
const entry = (o: Partial<TimeEntry> = {}): TimeEntry => ({ id: "e1", personId: "p1", personKind: "staff", personName: "Ana", date: "2026-03-02", from: 480, to: 1020, breakMin: 0, source: "manual", rosterId: null, note: null, runId: null, edited: null, ...o });
const line = (o: Partial<RunLine> = {}): RunLine => ({ personId: "p1", personName: "Ana", designation: "", rate: 10000, mult: PH_MULT, buckets: [], minutes: 480, adjustments: [], gross: 10000, net: 10000, expenseId: null, ...o });

describe("entriesFromRoster", () => {
  const on = new Set(["p1"]);
  it("turns an on-payroll shift into a schedule entry", () => {
    const [e] = entriesFromRoster([shift()], [], on, "u1");
    expect(e).toMatchObject({ source: "schedule", rosterId: "s1", breakMin: 0, runId: null, edited: null, personId: "p1", from: 480, to: 1020, date: "2026-03-02" });
  });
  it("skips shifts already copied and people not on payroll", () => {
    expect(entriesFromRoster([shift()], [entry({ rosterId: "s1" })], on, "u1")).toEqual([]);
    expect(entriesFromRoster([shift({ personId: "p2" })], [], on, "u1")).toEqual([]);
  });
  it("copies a coach-with-login shift under the login's id", () => {
    const [e] = entriesFromRoster([shift({ personId: "c1", personKind: "coach" })], [], new Set(["u9"]), "u1", new Map([["c1", "u9"]]));
    expect(e).toMatchObject({ personId: "u9", personKind: "staff", rosterId: "s1" });
    expect(entriesFromRoster([shift({ personId: "c1", personKind: "coach" })], [], new Set(["u9"]), "u1")).toEqual([]);
  });
  it("is idempotent", () => {
    const first = entriesFromRoster([shift()], [], on, "u1");
    expect(entriesFromRoster([shift()], first.map((e, i) => ({ ...e, id: `n${i}` })), on, "u1")).toEqual([]);
  });
});

describe("finalizeWrites", () => {
  const run = { id: "r1", periodStart: "2026-03-01", periodEnd: "2026-03-15" };
  it("locks only unlocked in-period entries of the given people", () => {
    const entries = [entry({ id: "a" }), entry({ id: "b", runId: "old" }), entry({ id: "c", date: "2026-03-16" }), entry({ id: "d", personId: "p9" })];
    expect(finalizeWrites(run, [line()], entries, true).entryIds).toEqual(["a"]);
  });
  it("makes one expense per positive net, none when off", () => {
    const lines = [line(), line({ personId: "p2", personName: "Ben", net: 0 })];
    expect(finalizeWrites(run, lines, [], true).expenses).toEqual([{ personId: "p1", payee: "Ana", amount: 10000 }]);
    expect(finalizeWrites(run, lines, [], false).expenses).toEqual([]);
  });
});
