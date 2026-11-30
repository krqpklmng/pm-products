import { describe, expect, it } from "vitest";
import { countSessions, slugify, toCsv, isoDay, fromIsoDay } from "./helpers";

describe("console helpers", () => {
  it("slugify makes a venue code", () => {
    expect(slugify("PKL Pickleball Box!")).toBe("pkl-pickleball-box");
    expect(slugify("  Ñino's  Courts ")).toBe("nino-s-courts");
    expect(slugify("x".repeat(60))).toHaveLength(30);
  });
  it("toCsv quotes commas, quotes and newlines", () => {
    expect(toCsv([["a", "b"], ["1,2", 'say "hi"'], ["line\nbreak", 3]])).toBe('a,b\r\n"1,2","say ""hi"""\r\n"line\nbreak",3');
  });
  it("countSessions totals live devices per tenant", () => {
    const tree = { pkl: { pos: { d1: {}, d2: {} } }, abc: { pos: { d1: {} }, queue: { x: {} } } };
    expect(countSessions(tree)).toEqual({ total: 4, byTenant: { pkl: 2, abc: 2 } });
    expect(countSessions(null)).toEqual({ total: 0, byTenant: {} });
  });
  it("isoDay round-trips in Manila time", () => {
    const ms = fromIsoDay("2026-12-01");
    expect(isoDay(ms)).toBe("2026-12-01");
    expect(new Date(ms).toISOString()).toBe("2026-11-30T16:00:00.000Z");
  });
});

import { expiryFromDay, dayFromExpiry } from "./helpers";
describe("module expiry days", () => {
  it("expiring on a day keeps it usable through that day", () => {
    const e = expiryFromDay("2026-12-01");
    expect(new Date(e).toISOString()).toBe("2026-12-01T16:00:00.000Z");
    expect(dayFromExpiry(e)).toBe("2026-12-01");
  });
});
