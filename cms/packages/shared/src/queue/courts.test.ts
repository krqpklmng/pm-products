import { describe, expect, it } from "vitest";
import { courtMove, gameClock, manualTier, recallPlan } from "./courts";

const m = (id: string, court: number | null, status = "playing") => ({ id, court, status }) as Parameters<typeof courtMove>[0][number];

describe("courtMove", () => {
  it("moves to a free court", () => expect(courtMove([m("a", 2)], 2, 4)).toEqual([{ id: "a", court: 4 }]));
  it("swaps with the game on the other court, called or playing", () => expect(courtMove([m("a", 2), m("b", 1, "called")], 2, 1)).toEqual([{ id: "a", court: 1 }, { id: "b", court: 2 }]));
  it("ignores ready and ended matches that still carry a court number", () => expect(courtMove([m("a", 2), m("b", 1, "ready"), m("c", 1, "done")], 2, 1)).toEqual([{ id: "a", court: 1 }]));
  it("does nothing for an empty court or the same court", () => { expect(courtMove([m("a", 2)], 3, 1)).toEqual([]); expect(courtMove([m("a", 2)], 2, 2)).toEqual([]); });
});

describe("gameClock", () => {
  const MIN = 60000;
  it("counts up with no limit", () => expect(gameClock(0, null, 20 * MIN)).toEqual({ ms: 20 * MIN, tone: "", over: 0 }));
  it("turns soon 3 minutes before, late at the limit", () => {
    expect(gameClock(0, 15, 11 * MIN).tone).toBe("");
    expect(gameClock(0, 15, 12 * MIN).tone).toBe("soon");
    expect(gameClock(0, 15, 15 * MIN)).toEqual({ ms: 15 * MIN, tone: "late", over: 0 });
    expect(gameClock(0, 15, 17 * MIN).over).toBe(2 * MIN);
  });
});

describe("recallPlan", () => {
  const M = (id: string, status: string, ks: string) => ({ id, status, team1: [...ks.slice(0, 2)], team2: [...ks.slice(2)] }) as Parameters<typeof recallPlan>[0][number];
  const ms = [M("r", "ready", "abcd"), M("c", "called", "efgh"), M("p", "playing", "ijkl")];
  const ps = [{ key: "x", status: "rest" }, { key: "y", status: "hold" }, { key: "z", status: "left" }, { key: "a", status: "available" }] as Parameters<typeof recallPlan>[1];
  it("next: only lined-up matches", () => expect(recallPlan(ms, ps, "next")).toEqual({ cancel: ["r"], back: [], players: 4 }));
  it("called: also called, never playing", () => expect(recallPlan(ms, ps, "called")).toEqual({ cancel: ["r", "c"], back: [], players: 8 }));
  it("all: also Rest and Hold, not Left", () => expect(recallPlan(ms, ps, "all")).toEqual({ cancel: ["r", "c"], back: ["x", "y"], players: 10 }));
});

describe("manualTier", () => {
  it("wider when more than one level apart, ignoring no level", () => {
    expect(manualTier([{ lv: 2 }, { lv: 3 }, { lv: 0 }, { lv: 3 }])).toBe(1);
    expect(manualTier([{ lv: 1 }, { lv: 3 }, { lv: 2 }, { lv: 2 }])).toBe(2);
    expect(manualTier([{ lv: 0 }, { lv: 0 }])).toBe(1);
  });
});
