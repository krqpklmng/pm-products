import { describe, expect, it } from "vitest";
import { guardState } from "./guardState";

const claims = { t: "pkl", r: "cashier", lv: 1, m: { core: 2_000_000_000 }, lim: { courts: 4 } };
describe("guardState", () => {
  it("loading → loading; no user → signed-out", () => {
    expect(guardState({ loading: true, user: null, claims: null })).toBe("loading");
    expect(guardState({ loading: false, user: null, claims: null })).toBe("signed-out");
  });
  it("user without tenant claims → no-claims (V1 account not yet activated)", () => {
    expect(guardState({ loading: false, user: { uid: "u" }, claims: null })).toBe("no-claims");
  });
  it("platform owner without tenant → owner; tenant user → ready", () => {
    expect(guardState({ loading: false, user: { uid: "u" }, claims: null, platformOwner: true })).toBe("owner");
    expect(guardState({ loading: false, user: { uid: "u" }, claims })).toBe("ready");
  });
});
