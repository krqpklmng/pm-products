import { describe, expect, it } from "vitest";
import { mergeUsageDays, parseUsageDays, sumUsageDays, summarizeUsage, usageValue } from "./usage";

const c = { req: 484, input: 1138, output: 971199, cw5m: 0, cw1h: 3129897, cacheRead: 153724321 };
const M = "claude-opus-5-5";

describe("Claude usage", () => {
  it("values tokens at list prices", () => {
    expect(usageValue(M, c)!.total).toBeCloseTo(75.21, 2);
    expect(usageValue(M, { ...c, input: 0, output: 0, cw1h: 0, cw5m: 1e6, cacheRead: 0 })!.total).toBe(5);
  });
  it("leaves unknown models unpriced but still counts their tokens", () => {
    const s = summarizeUsage({ "2026-11-24": { mystery: c } });
    expect(s.unpriced).toEqual(["mystery"]);
    expect(s.value.total).toBe(0);
    expect(s.counts.req).toBe(484);
  });
  it("rejects malformed payloads", () => {
    expect(parseUsageDays({ "2026-11-24": { [M]: c } })).toEqual({ "2026-11-24": { [M]: c } });
    expect(parseUsageDays({ nope: { [M]: c } })).toBeNull();
    expect(parseUsageDays({ "2026-11-24": { [M]: { ...c, output: -1 } } })).toBeNull();
    expect(parseUsageDays([])).toBeNull();
  });
  it("re-sync never loses days or shrinks totals", () => {
    const prev = { "2026-11-23": { [M]: c }, "2026-11-24": { [M]: c } };
    const r = mergeUsageDays(prev, { "2026-11-24": { [M]: { ...c, output: 1 } }, "2026-11-25": { [M]: c } });
    expect(Object.keys(r)).toHaveLength(3);
    expect(r["2026-11-24"]![M]).toEqual(c);
  });
  it("sums computers", () => {
    expect(sumUsageDays([{ "2026-11-24": { [M]: c } }, { "2026-11-24": { [M]: c } }])["2026-11-24"]![M]!.req).toBe(968);
  });
});
