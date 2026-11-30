import { describe, expect, it } from "vitest";
import { dateKey, isoPlus, planEnd, todayISO } from "./dates";

describe("dates (Asia/Manila)", () => {
  it("dateKey uses Manila day", () => {
    expect(dateKey(new Date("2026-11-23T17:00:00Z"))).toBe("20261124");
    expect(todayISO(new Date("2026-11-23T15:00:00Z"))).toBe("2026-11-23");
  });
  it("isoPlus crosses months", () => {
    expect(isoPlus("2026-01-30", 3)).toBe("2026-02-02");
    expect(isoPlus("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("planEnd months and days", () => {
    expect(planEnd("2026-01-31", 1, "months")).toBe("2026-02-28");
    expect(planEnd("2026-11-19", 1, "months")).toBe("2026-12-18");
    expect(planEnd("2026-11-01", 7, "days")).toBe("2026-11-07");
  });
});
