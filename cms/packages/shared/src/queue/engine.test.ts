import { describe, expect, it } from "vitest";
import { buildMatch, ctxOf, DEFAULT_QS, isHard, isValid, pairKey, planTick, waitMin, type QPlayer } from "./engine";

const NOW = 10_000_000;
const P = (key: string, lv: number, waitMinAgo = 10, x: Partial<QPlayer> = {}): QPlayer =>
  ({ key, name: key, lv, pref: "near", status: "available", waitSince: NOW - waitMinAgo * 60000, frozen: 0, holdUntil: 0, games: 0, pairId: null, gs: 0, ...x });

describe("queue rules (V1 engine)", () => {
  it("wait minutes include frozen time; resting players don't accrue", () => {
    expect(waitMin(P("a", 1, 10), NOW)).toBe(10);
    expect(waitMin(P("a", 1, 10, { status: "rest", frozen: 5 * 60000 }), NOW)).toBe(5);
  });
  it("Beginner and Advanced are never matched (hard rule)", () => {
    expect(isHard([P("a", 1), P("b", 5), P("c", 3), P("d", 3)])).toBe(true);
    expect(isHard([P("a", 1), P("b", 4), P("c", 3), P("d", 3)])).toBe(false);
  });
  it("'near' allows one level apart; long waits relax by one step each", () => {
    expect(isValid([P("a", 2), P("b", 3), P("c", 2), P("d", 3)], NOW, DEFAULT_QS)).toBe(true);
    expect(isValid([P("a", 2, 1), P("b", 4, 1), P("c", 2, 1), P("d", 4, 1)], NOW, DEFAULT_QS)).toBe(false);
    expect(isValid([P("a", 2, 20), P("b", 4, 20), P("c", 2, 20), P("d", 4, 20)], NOW, DEFAULT_QS)).toBe(true);
    expect(isValid([P("a", 3, 1, { pref: "same" }), P("b", 3), P("c", 3), P("d", 4)], NOW, DEFAULT_QS)).toBe(false);
  });
  it("balances teams: 4+1 vs 3+2", () => {
    const ps = [P("a", 4), P("b", 3), P("c", 2), P("d", 1)];
    const r = buildMatch(ps, ctxOf(ps, DEFAULT_QS, {}, {}, NOW), 2)!;
    const sum = (t: QPlayer[]) => t[0]!.lv + t[1]!.lv;
    expect(Math.abs(sum(r.t1) - sum(r.t2))).toBe(0);
  });
  it("avoids repeat partners when teams are otherwise equal", () => {
    const ps = [P("a", 3), P("b", 3), P("c", 3), P("d", 3)];
    const r = buildMatch(ps, ctxOf(ps, DEFAULT_QS, { [pairKey("a", "b")]: 3 }, {}, NOW), 1)!;
    const teams = [r.t1.map((p) => p.key).sort().join(""), r.t2.map((p) => p.key).sort().join("")];
    expect(teams).not.toContain("ab");
  });
  it("a group of two stays on the same team", () => {
    const ps = [P("a", 3, 10, { pairId: "g", gs: 2 }), P("b", 3, 10, { pairId: "g", gs: 2 }), P("c", 3), P("d", 3)];
    const r = buildMatch(ps, ctxOf(ps, DEFAULT_QS, { [pairKey("a", "b")]: 9 }, {}, NOW), 1)!;
    const t1 = r.t1.map((p) => p.key);
    expect(t1.includes("a")).toBe(t1.includes("b"));
  });
  it("'Just the next 4' mode keeps queue order and no team split", () => {
    const ps = [P("a", 3, 40), P("b", 3, 30), P("c", 3, 20), P("d", 3, 10)];
    const r = buildMatch(ps, ctxOf(ps, { ...DEFAULT_QS, TEAM_MODE: "next4" }, {}, {}, NOW), 1)!;
    expect(r.noTeams).toBe(true);
  });
});

describe("planTick", () => {
  it("releases expired holds, replaces a player who left and fills to depth", () => {
    const players = [P("a", 3), P("b", 3), P("c", 3), P("d", 3), P("e", 3, 5, { status: "hold", holdUntil: NOW - 1 }), P("f", 3), P("g", 3), P("h", 3), P("x", 3, 1, { status: "left" })];
    const matches = [{ id: "m0", status: "ready" as const, team1: ["x", "a"], team2: ["b", "c"], tier: 1, noTeams: false, court: null, formedAt: 1 }];
    const r = planTick({ players, matches, settings: DEFAULT_QS, openCourts: 4, partnerCounts: {}, opponentCounts: {}, now: NOW });
    expect(r.releaseHolds).toEqual(["e"]);
    expect(r.cancel).toEqual([]);
    expect(r.replace).toHaveLength(1);
    expect(r.replace[0]).toMatchObject({ id: "m0", out: "x", called: false });
    expect(r.create).toHaveLength(1); // depth = ceil(4/2) = 2 ready matches, m0 is one of them
    const keys = [...r.create.flatMap((m) => [...m.team1, ...m.team2]), ...r.replace[0]!.team1, ...r.replace[0]!.team2];
    expect(new Set(keys).size).toBe(8);
    expect(keys).not.toContain("x");
  });
  it("players without a level never get matched", () => {
    const players = [P("a", 0), P("b", 3), P("c", 3), P("d", 3)];
    expect(planTick({ players, matches: [], settings: DEFAULT_QS, openCourts: 2, partnerCounts: {}, opponentCounts: {}, now: NOW }).create).toEqual([]);
  });
});

import { roster } from "./engine";
describe("roster (checked-in players of the active session)", () => {
  it("joins paid slots, queue state and accounts; drops lone group members", () => {
    const paid = {
      k1: { name: "Ana", session: "E1", checkedIn: true, cid: "c1", checkedInAt: 5 },
      k2: { name: "Ben", session: "E1", checkedIn: true, handle: "ben" },
      k3: { name: "Cy", session: "E1", checkedIn: false },
      k4: { name: "Di", session: "M1", checkedIn: true },
    };
    const q = { k1: { status: "rest" as const, games: 2, pairId: "g1", waitSince: 3 }, k2: { pairId: "g9" } };
    const cs = [{ id: "c1", name: "Ana", level: "Novice", pref: "same" as const }, { id: "c2", name: "Ben", reclubHandle: "ben", level: "Advanced" }];
    const r = roster(paid, q, cs, "E1", 100);
    expect(r.map((p) => p.key)).toEqual(["k1", "k2"]);
    expect(r[0]).toMatchObject({ lv: 2, pref: "same", status: "rest", games: 2, cid: "c1", waitSince: 3, pairId: null, gs: 1 });
    expect(r[1]).toMatchObject({ lv: 5, pref: "near", status: "available", waitSince: 100, cid: "c2" });
  });
});
