import { describe, expect, it } from "vitest";
import { PAY_DEFAULTS, type PayRate, type TimeEntry } from "@pm/shared";
import { checkTimes, dayRows, dur, parseDraft, periodLabel, personRows, toHHMM, toMin } from "./hoursPure";

const rate: PayRate = { personId: "p1", personKind: "staff", personName: "Ana", rate: 8000, restDays: [4], mult: null, active: true };
const e = (o: Partial<TimeEntry>): TimeEntry => ({ id: "e", personId: "p1", personKind: "staff", personName: "Ana", date: "2026-11-16", from: 840, to: 1320, breakMin: 0, source: "schedule", rosterId: null, note: null, runId: null, edited: null, ...o });
const s = { ...PAY_DEFAULTS, holidays: {} };

describe("formatting", () => {
  it("durations and labels", () => {
    expect(dur(5260)).toBe("87h 40m"); expect(dur(720)).toBe("12h"); expect(dur(0)).toBe("—"); expect(dur(40)).toBe("40m");
    expect(periodLabel("2026-11-16", "2026-11-30")).toBe("Nov 16 – 30, 2026");
    expect(periodLabel("2026-11-30", "2026-12-06")).toBe("Nov 30 – Dec 6, 2026");
  });
  it("time inputs", () => { expect(toMin("14:20")).toBe(860); expect(toMin("")).toBeNull(); expect(toHHMM(1500)).toBe("01:00"); });
});

describe("checkTimes", () => {
  it("accepts a next-day end up to 6 AM", () => { expect(checkTimes(1320, 1800, 0)).toBe(""); });
  it("rejects bad times", () => {
    expect(checkTimes(1320, 1801, 0)).toMatch(/6:00 AM/);
    expect(checkTimes(600, 600, 0)).toMatch(/before/);
    expect(checkTimes(null, 600, 0)).toMatch(/start/);
    expect(checkTimes(600, 700, 100)).toMatch(/Break/);
    expect(checkTimes(600, 1000, -5)).toMatch(/Break/);
  });
});

describe("parseDraft", () => {
  it("reads an earlier end as the next day, up to 6 AM", () => {
    expect(parseDraft({ from: "22:00", to: "01:00", brk: "" })).toMatchObject({ from: 1320, to: 1500, brk: 0, err: "" });
    expect(parseDraft({ from: "22:00", to: "06:00", brk: "30" }).err).toBe("");
    expect(parseDraft({ from: "22:00", to: "07:00", brk: "0" }).err).toMatch(/6:00 AM/);
    expect(parseDraft({ from: "14:00", to: "", brk: "0" }).err).toMatch(/end/);
    expect(parseDraft({ from: "14:00", to: "22:00", brk: "abc" }).err).toMatch(/Break/);
  });
});

describe("personRows", () => {
  it("splits regular, OT and night, and includes a person with no hours", () => {
    const rows = personRows([e({}), e({ id: "x", date: "2026-11-17", to: 1410 })], [rate, { ...rate, personId: "p2", personName: "Lea" }], s, []);
    const ana = rows.find((r) => r.personId === "p1")!;
    expect(ana.regular).toBe(960); expect(ana.ot).toBe(90); expect(ana.night).toBe(90);
    expect(ana.gross).toBe(64000 + 64000 + 15000 + 1500); // 8h + 8h + 1.5h OT at x1.25 + night 10% of the OT (it is all after 10 PM)
    expect(rows.find((r) => r.personId === "p2")!.gross).toBe(0);
  });
});

describe("dayRows", () => {
  const rows = dayRows("2026-11-16", "2026-11-22", [e({}), e({ id: "b", date: "2026-11-19", from: 840, to: 1080 })], rate, s);
  it("has every date, off days thin, rest day paid at the rest multiplier", () => {
    expect(rows).toHaveLength(7);
    expect(rows[1]).toMatchObject({ entry: null, kind: "ordinary", pay: 0 });
    expect(rows[3]).toMatchObject({ kind: "rest", hours: 240, pay: 41600 });
    expect(rows[0]!.pay).toBe(64000);
  });
  it("puts day totals on the first of two stints", () => {
    const r = dayRows("2026-11-16", "2026-11-16", [e({ id: "a", to: 1000 }), e({ id: "b", from: 1100, to: 1320 })], rate, s);
    expect(r).toHaveLength(2); expect(r[0]!.hours).toBe(160 + 220); expect(r[1]).toMatchObject({ first: false, hours: 0, pay: 0 });
  });
});
