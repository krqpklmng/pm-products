import { describe, expect, it } from "vitest";
import { PH_MULT } from "@pm/shared";
import { withDefaultHolidays } from "@/data/payrollPure";
import { coachLogins, multText, parseMult, payPeople, samePay } from "./people";

describe("samePay", () => {
  it("ignores key order, sees changes", () => {
    const a = { period: "semi", mult: PH_MULT, otAfterMin: 480, nightFrom: 0, nightTo: 0, holidays: { "2026-01-01": "regular", "2026-02-02": "special" }, holidayNames: {} } as const;
    expect(samePay(a, { ...a, holidays: { "2026-02-02": "special", "2026-01-01": "regular" } })).toBe(true);
    expect(samePay(a, { ...a, otAfterMin: 420 })).toBe(false);
    expect(samePay(a, { ...a, holidays: {} })).toBe(false);
  });
  it("an emptied year is clean once defaults are applied, like the saved one", () => {
    const saved = { period: "semi", mult: PH_MULT, otAfterMin: 480, nightFrom: 0, nightTo: 0, ...withDefaultHolidays({ holidays: {}, holidayNames: {} }) } as const;
    expect(samePay(saved, { ...saved, ...withDefaultHolidays({ holidays: {}, holidayNames: {} }) })).toBe(true);
    expect(samePay(saved, { ...saved, holidays: {}, holidayNames: {} })).toBe(false);
  });
});

describe("payPeople", () => {
  it("skips deleted staff and coaches already linked to a login", () => {
    const r = payPeople(
      [{ id: "u1", name: "Ana", designation: "Front desk" }, { id: "u2", name: "Gone", deleted: true }, { id: "u3", name: "Migs", coachId: "c1" }],
      [{ id: "c1", name: "Migs", uid: "u3", active: true }, { id: "c2", name: "Bea", uid: null, active: true }, { id: "c3", name: "Off", uid: null, active: false }]);
    expect(r.map((p) => [p.id, p.kind, p.designation])).toEqual([["u1", "staff", "Front desk"], ["c2", "coach", "Coach"], ["u3", "staff", ""]]);
  });
  it("hides turned-off logins unless they still have a rate", () => {
    const s = [{ id: "u1", name: "Off", active: false }, { id: "u2", name: "Off rated", active: false }, { id: "u3", name: "On", active: true }];
    expect(payPeople(s, [], new Set(["u2"])).map((p) => p.id)).toEqual(["u2", "u3"]);
    expect(payPeople(s, []).map((p) => p.id)).toEqual(["u3"]);
  });
});
describe("coachLogins", () => {
  it("maps a coach profile id to its login uid", () => {
    expect(coachLogins([{ id: "u1", coachId: "c1" }, { id: "u2" }, { id: "u3" }], [{ id: "c2", uid: "u2" }, { id: "c3", uid: null }]))
      .toEqual(new Map([["c2", "u2"], ["c1", "u1"]]));
  });
});
describe("parseMult", () => {
  it("round-trips defaults and rejects out of range", () => {
    expect(parseMult(multText(PH_MULT))).toEqual(PH_MULT);
    expect(parseMult({ ...multText(PH_MULT), rest: "0.9" })).toBeNull();
    expect(parseMult({ ...multText(PH_MULT), night: "5.5" })).toBeNull();
    expect(parseMult({ ...multText(PH_MULT), night: "" })).toBeNull();
  });
});
