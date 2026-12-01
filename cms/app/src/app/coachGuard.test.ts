import { describe, expect, it } from "vitest";
import { coachGuard } from "./coachGuard";

const C = (r: string, t = "pkl") => ({ t, r, lv: 1, m: { core: 2_000_000_000 }, lim: { courts: 4 } });
const s = (claims: ReturnType<typeof C> | null, coachId: string | null | undefined, loading = false, user: { uid: string } | null = { uid: "u" }) => ({ loading, user, claims, coachId });
describe("coach view guard", () => {
  it("loading and signed out", () => { expect(coachGuard(s(null, null, true), "pkl")).toBe("loading"); expect(coachGuard(s(null, null, false, null), "pkl")).toBe("signed-out"); });
  it("a coach of this venue is in", () => expect(coachGuard(s(C("coach"), "m"), "pkl")).toBe("ready"));
  it("a coach of another venue is told so", () => expect(coachGuard(s(C("coach", "abc"), "m"), "pkl")).toBe("wrong-venue"));
  it("an owner who coaches is in", () => expect(coachGuard(s(C("owner"), "m"), "pkl")).toBe("ready"));
  it("a cashier without a coach profile is not a coach", () => expect(coachGuard(s(C("cashier"), null), "pkl")).toBe("not-coach"));
  it("waits while the profile link loads (undefined); a coach login with no profile is not a coach", () => {
    expect(coachGuard(s(C("coach"), undefined), "pkl")).toBe("loading");
    expect(coachGuard(s(C("coach"), null), "pkl")).toBe("not-coach");
  });
});
