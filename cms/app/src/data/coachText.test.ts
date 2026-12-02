import { describe, expect, it } from "vitest";
import { coachErrorText } from "./coachText";

describe("coach copy", () => {
  it("maps Worker errors to plain words", () => {
    expect(coachErrorText("coach_limit", { limit: 3 })).toBe("Your plan allows 3 coaches. Turn one off or ask PickleManage for more.");
    expect(coachErrorText("email_taken")).toBe("That email already has a PickleManage login. Use another email.");
    expect(coachErrorText("bad_email")).toBe("Check the email address.");
    expect(coachErrorText("weird")).toBe("Couldn't save (weird).");
  });
  it("not allowed points to Permissions", () => expect(coachErrorText("not_allowed")).toBe("Your role can't manage coach profiles. Ask an owner to change it in Permissions."));
});
