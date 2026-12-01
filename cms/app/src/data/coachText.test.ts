import { describe, expect, it } from "vitest";
import { coachErrorText, venueKeeps } from "./coachText";

describe("coach copy", () => {
  it("maps Worker errors to plain words", () => {
    expect(coachErrorText("coach_limit", { limit: 3 })).toBe("Your plan allows 3 coaches. Turn one off or ask PickleManage for more.");
    expect(coachErrorText("email_taken")).toBe("That email already has a PickleManage login. Use another email.");
    expect(coachErrorText("bad_email")).toBe("Check the email address.");
    expect(coachErrorText("weird")).toBe("Couldn't save (weird).");
  });
  it("venue keeps client price minus coach pay (negative when pay is higher)", () => {
    expect(venueKeeps(100000, 70000)).toBe(30000);
    expect(venueKeeps(50000, 70000)).toBe(-20000);
  });
});
