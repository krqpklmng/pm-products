import { describe, expect, it } from "vitest";
import { ctxOf, DEFAULT_QS, rankReplacements, type QMatch, type QPlayer } from "./engine";

const NOW = 10_000_000;
const P = (key: string, lv: number, ago = 10, x: Partial<QPlayer> = {}): QPlayer => ({ key, name: key, lv, pref: "near", status: "available", waitSince: NOW - ago * 60000, frozen: 0, holdUntil: 0, games: 0, pairId: null, gs: 0, ...x });
const M = (id: string, t1: string[], t2: string[]): QMatch => ({ id, status: "ready", court: null, team1: t1, team2: t2, tier: 1, formedAt: 1 });
const base = [P("a", 3), P("b", 3), P("c", 3), P("d", 3)], m = M("1", ["a", "b"], ["c", "d"]);
const rank = (extra: QPlayer[], matches = [m]) => { const all = [...base, ...extra]; return rankReplacements(m, "b", all, matches, ctxOf(all, DEFAULT_QS, { a__x: 2 }, {}, NOW)); };

describe("replace a player", () => {
  it("level fit first, then not just played, then longest wait", () => {
    expect(rank([P("wide", 1, 60), P("fresh", 3, 1, { games: 1 }), P("short", 3, 5), P("long", 3, 14)]).map((r) => [r.p.key, r.tier, r.recent]))
      .toEqual([["long", 1, false], ["short", 1, false], ["fresh", 1, true], ["wide", 2, false]]);
  });
  it("skips resting, grouped, no level, busy, and Beginner with Advanced", () => {
    const busy = ["q", "r", "s", "t"].map((k) => P(k, 3));
    expect(rank([P("rest", 3, 9, { status: "rest" }), P("grp", 3, 9, { pairId: "z" }), P("nolv", 0), ...busy], [m, M("2", ["q", "r"], ["s", "t"])])).toEqual([]);
    const adv = [P("a", 5), P("b", 4), P("c", 4), P("d", 4), P("beg", 1)];
    expect(rankReplacements(m, "b", adv, [m], ctxOf(adv, DEFAULT_QS, {}, {}, NOW))).toEqual([]);
  });
  it("keeps the seat and reports partner history and balance", () => {
    expect(rank([P("x", 3)])[0]).toMatchObject({ team1: ["a", "x"], team2: ["c", "d"], levelGap: 0, partner: { name: "a", times: 2 } });
  });
});
