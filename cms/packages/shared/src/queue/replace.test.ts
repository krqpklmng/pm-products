import { describe, expect, it } from "vitest";
import { ctxOf, DEFAULT_QS, planTick, rankReplacements, roster, type QMatch, type QPlayer } from "./engine";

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

describe("auto-replace in the queue tick", () => {
  const tick = (players: QPlayer[], matches: QMatch[], stopped = false) => planTick({ players, matches, settings: { ...DEFAULT_QS, READY_DEPTH: 1 }, openCourts: 1, courts: [{ n: 1, open: true }], partnerCounts: {}, opponentCounts: {}, now: NOW, stopped });
  const C = (x: Partial<QMatch> = {}): QMatch => ({ ...M("1", ["a", "b"], ["c", "d"]), status: "called", court: 1, calledAt: NOW - 1000, ...x });
  it("left, resting and on hold players in a lined-up match are replaced by the best fit", () => {
    for (const st of ["left", "rest", "hold"] as const) {
      const r = tick([P("a", 3), P("b", 3, 9, { status: st }), P("c", 3), P("d", 3), P("near", 3, 5), P("far", 3, 20)], [m]);
      expect(r.replace).toEqual([expect.objectContaining({ id: "1", out: "b", in: "far", team1: ["a", "far"], called: false })]);
      expect(r.cancel).toEqual([]);
    }
  });
  it("a called match is replaced too, and flagged so it gets called again", () => {
    const r = tick([P("a", 3), P("b", 3, 9, { status: "left" }), P("c", 3), P("d", 3), P("x", 3)], [C()]);
    expect(r.replace).toEqual([expect.objectContaining({ id: "1", out: "b", in: "x", called: true })]);
  });
  it("a player no longer checked in is replaced too", () => {
    expect(tick([P("a", 3), P("c", 3), P("d", 3), P("x", 3)], [m]).replace).toEqual([expect.objectContaining({ out: "b", in: "x" })]);
  });
  it("two players out are both replaced, with different players", () => {
    const r = tick([P("a", 3, 9, { status: "left" }), P("b", 3, 9, { status: "rest" }), P("c", 3), P("d", 3), P("x", 3), P("y", 3)], [m]);
    expect(r.replace.map((x) => x.in).sort()).toEqual(["x", "y"]);
    expect(r.replace[1]!.team1).toEqual(expect.arrayContaining(["x", "y"]));
  });
  it("no one fits: the match is cancelled, lined up or called", () => {
    expect(tick([P("a", 3), P("b", 3, 9, { status: "left" }), P("c", 3), P("d", 3)], [m]).cancel).toEqual(["1"]);
    expect(tick([P("a", 3), P("b", 3, 9, { status: "left" }), P("c", 3), P("d", 3)], [C()]).cancel).toEqual(["1"]);
  });
  it("a playing match is never touched, and nothing is replaced while matchmaking is stopped", () => {
    const ps = [P("a", 3), P("b", 3, 9, { status: "left" }), P("c", 3), P("d", 3), P("x", 3)];
    expect(tick(ps, [C({ status: "playing" })]).replace).toEqual([]);
    expect(tick(ps, [m], true).replace).toEqual([]);
  });
  it("roster carries lastGame", () => {
    const L = roster({ k: { name: "Ana", session: "S", checkedIn: true, checkedInAt: NOW } }, { k: { lastGame: true } }, [], "S", NOW);
    expect(L[0]!.lastGame).toBe(true);
  });
});
