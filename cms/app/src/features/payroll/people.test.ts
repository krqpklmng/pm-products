import { describe, expect, it } from "vitest";
import { PH_MULT } from "@pm/shared";
import { multText, parseMult, payPeople } from "./people";

describe("payPeople", () => {
  it("skips deleted staff and coaches already linked to a login", () => {
    const r = payPeople(
      [{ id: "u1", name: "Ana", designation: "Front desk" }, { id: "u2", name: "Gone", deleted: true }, { id: "u3", name: "Migs", coachId: "c1" }],
      [{ id: "c1", name: "Migs", uid: "u3", active: true }, { id: "c2", name: "Bea", uid: null, active: true }, { id: "c3", name: "Off", uid: null, active: false }]);
    expect(r.map((p) => [p.id, p.kind, p.designation])).toEqual([["u1", "staff", "Front desk"], ["c2", "coach", "Coach"], ["u3", "staff", ""]]);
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
