import { describe, expect, it } from "vitest";
import { guardState, liveReady } from "./guardState";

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

describe("liveReady", () => {
  it("waits until live data runs for the signed-in venue (pages read its collections on first render)", () => {
    expect(liveReady("pkl", null, false)).toBe(false);   // first render, startLive not yet run
    expect(liveReady("pkl", "old", false)).toBe(false);  // switched venue, old listeners still up
    expect(liveReady("pkl", "pkl", false)).toBe(true);
  });
  it("demo mode never runs startLive, so it never waits", () => {
    expect(liveReady("pkl", null, true)).toBe(true);
  });
});
