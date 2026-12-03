import { describe, expect, it } from "vitest";
import { cooldownMs, recordFail } from "./loginCooldown";

describe("login cooldown", () => {
  it("allows 4 wrong tries, then steps up and caps at 15 min", () => {
    expect([1, 2, 3, 4].map(cooldownMs)).toEqual([0, 0, 0, 0]);
    expect([5, 6, 7, 8, 20].map(cooldownMs)).toEqual([30_000, 60_000, 300_000, 900_000, 900_000]);
  });

  it("recordFail counts and sets the unlock time", () => {
    expect(recordFail({ fails: 0, until: 0 }, 1000)).toEqual({ fails: 1, until: 0 });
    expect(recordFail({ fails: 4, until: 0 }, 1000)).toEqual({ fails: 5, until: 31_000 });
  });
});
