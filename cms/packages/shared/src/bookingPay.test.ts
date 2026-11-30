import { describe, expect, it } from "vitest";
import { cleanRef, payStage, reusedBy, waitText } from "./bookingPay";

describe("online booking payment", () => {
  it("cleans references so spaces and dashes don't hide a reuse", () => {
    expect(cleanRef(" 9012 345-678901 ")).toBe("9012345678901");
    expect(cleanRef("ab12cd")).toBe("AB12CD");
    expect(cleanRef(null)).toBe("");
  });
  it("stages", () => {
    expect(payStage({ status: "pending", payRef: "1" })).toBe("toVerify");
    expect(payStage({ status: "reserved", payRef: "1", payVerifiedAt: {} })).toBe("verified");
    expect(payStage({ status: "reserved", payRef: "1" })).toBe(null); // approved before verification existed
    expect(payStage({ status: "pending", payRef: null })).toBe(null);
    expect(payStage({ status: "paid", payRef: "1", payVerifiedAt: {} })).toBe(null);
  });
  it("finds other requests with the same reference, not the same request", () => {
    const s = (id: string, at: number | null, payRef = "9012345678901", group = id) => ({ id, group, payRef, createdAt: at == null ? null : { seconds: at, nanoseconds: 0 } });
    const me = s("a", 100);
    expect(reusedBy([me], [me, s("b", 100), s("c", 200, "9012 345 678901")]).map((x) => x.id)).toEqual(["c"]);
    expect(reusedBy([me], [me, s("a2", 100, undefined, "a"), s("z", 300, "777777")])).toEqual([]);
    expect(reusedBy([s("a", null)], [s("b", null)]).map((x) => x.id)).toEqual(["b"]); // no time: warn rather than miss it
    expect(reusedBy([s("a", 1, "")], [s("b", 2, "")])).toEqual([]);
  });
  it("waiting time", () => {
    const t = 1_000_000_000_000, at = (min: number) => ({ seconds: (t - min * 60_000) / 1000, nanoseconds: 0 });
    expect(waitText(at(0), t)).toBe("just now");
    expect(waitText(at(5), t)).toBe("5 min");
    expect(waitText(at(119), t)).toBe("1 hr");
    expect(waitText(at(60 * 50), t)).toBe("2 days");
    expect(waitText(at(60 * 24), t)).toBe("1 day");
    expect(waitText(null, t)).toBe("");
  });
});
