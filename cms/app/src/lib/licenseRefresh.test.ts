import { describe, expect, it } from "vitest";
import { shouldRefresh } from "./licenseRefresh";

describe("shouldRefresh (token vs license mirror)", () => {
  it("refreshes when the mirror is newer than the token", () => {
    expect(shouldRefresh(5, 4, null, 1000)).toBe(true);
  });
  it("does nothing when the token is current", () => {
    expect(shouldRefresh(4, 4, null, 1000)).toBe(false);
    expect(shouldRefresh(3, 4, null, 1000)).toBe(false);
  });
  it("tries once per version, then waits 60 s before retrying (no refresh loop)", () => {
    expect(shouldRefresh(5, 4, { version: 5, at: 1000 }, 30_000)).toBe(false);
    expect(shouldRefresh(5, 4, { version: 5, at: 1000 }, 61_001)).toBe(true);
    expect(shouldRefresh(6, 4, { version: 5, at: 1000 }, 2000)).toBe(true);
  });
});
