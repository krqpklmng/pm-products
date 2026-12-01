import { describe, expect, it } from "vitest";
import { coachKey, type AvailSeries, type CoachProfile } from "@pm/shared";
import { coachChoices } from "./coachChoices";

const P = (id: string, name: string, x: Partial<CoachProfile> = {}): CoachProfile => ({ id, name, uid: null, email: "", active: true, bookable: true, clientRate: 100000, payRate: 70000, intro: "", color: "#000", ...x });
const S = (coachId: string, from: number, to: number): AvailSeries => ({ id: coachId, coachId, name: null, days: [3], ranges: [{ from, to }], autoAccept: true, start: "2026-12-01", end: null, color: "g", exceptions: {} });
const base = { series: [S("m", 6, 10), S("r", 6, 10), S("p", 18, 20), S("z", 6, 10)], date: "2026-12-09", hour: 7, hours: 1, manager: false };

describe("coach choices for a booking", () => {
  it("hides coaches turned off or not bookable", () => {
    const L = coachChoices({ ...base, coaches: [P("m", "Migs"), P("x", "Off", { active: false }), P("y", "Hidden", { bookable: false })], takenCoach: new Set() });
    expect(L.map((c) => c.coach.id)).toEqual(["m"]);
  });
  it("free first, then busy and off; busy is never pickable; off has a next time", () => {
    const L = coachChoices({ ...base, coaches: [P("p", "Paolo"), P("r", "Ria"), P("m", "Migs")], takenCoach: new Set([coachKey("2026-12-09", 7, "r")]) });
    expect(L.map((c) => [c.coach.id, c.state])).toEqual([["m", "free"], ["r", "busy"], ["p", "off"]]);
    expect(L[2]!.next).toEqual({ date: "2026-12-09", hour: 18 });
    expect(L.find((c) => c.state === "busy")!.pickable).toBe(false);
  });
  it("only managers may pick a coach outside their hours", () => {
    const args = { ...base, coaches: [P("p", "Paolo")], takenCoach: new Set<string>() };
    expect(coachChoices(args)[0]!.pickable).toBe(false);
    expect(coachChoices({ ...args, manager: true })[0]!.pickable).toBe(true);
  });
});
