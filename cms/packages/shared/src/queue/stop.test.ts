import { describe, expect, it } from "vitest";
import { autoOut, DEFAULT_QS, doneAt, isDone, matchShort, planTick, type QMatch, type QPlayer } from "./engine";
import { displayState } from "./display";

const NOW = 10_000_000, MIN = 60000;
const P = (key: string, x: Partial<QPlayer> = {}): QPlayer => ({ key, name: key, lv: 3, pref: "near", status: "available", waitSince: NOW - 10 * MIN, frozen: 0, holdUntil: 0, games: 0, pairId: null, gs: 0, ...x });
const M = (id: string, status: QMatch["status"], ks: string, x: Partial<QMatch> = {}): QMatch => ({ id, status, team1: [ks[0]!, ks[1]!], team2: [ks[2]!, ks[3]!], tier: 1, noTeams: false, court: null, formedAt: 1, ...x });
const plan = (players: QPlayer[], matches: QMatch[], stopped = true) => planTick({ players, matches, settings: DEFAULT_QS, openCourts: 2, partnerCounts: {}, opponentCounts: {}, now: NOW, stopped });
const all = (s: string, x: Record<string, Partial<QPlayer>> = {}) => [...s].map((k) => P(k, x[k]));

describe("stop matchmaking", () => {
  it("forms nothing new but still calls complete lined-up matches", () => {
    const r = plan(all("abcdefgh"), [M("m", "ready", "abcd")]);
    expect(r.create).toEqual([]);
    expect(r.call).toEqual([{ id: "m", court: 1 }]);
    expect(plan(all("abcdefgh"), [M("m", "ready", "abcd")], false).create.length).toBeGreaterThan(0);
  });
  it("keeps a match that lost a player and calls the next complete one", () => {
    const r = plan(all("abcdefgh", { a: { status: "left" } }), [M("m", "ready", "abcd"), M("n", "ready", "efgh", { formedAt: 2 })]);
    expect(r.cancel).toEqual([]);
    expect(r.call).toEqual([{ id: "n", court: 1 }]);
  });
  it("keeps lined-up matches when levels or settings no longer fit", () => {
    expect(plan(all("abcd", { a: { lv: 1 }, b: { lv: 5 } }), [M("m", "ready", "abcd", { noTeams: true })]).cancel).toEqual([]);
  });
  it("still releases expired holds", () => expect(plan([P("a", { status: "hold", holdUntil: NOW - 1 })], []).releaseHolds).toEqual(["a"]));
  it("matchShort names players who can't play", () => {
    const ps = all("abcd", { b: { status: "rest" } }).filter((p) => p.key !== "d");
    expect(matchShort(M("m", "ready", "abcd"), ps, [M("x", "playing", "aqrs")])).toEqual(["a", "b", "d"]);
  });
  it("done means available and in no remaining match, so an undone End game is not done", () => {
    expect(isDone(P("a"), [M("m", "done", "abcd")])).toBe(true);
    expect(isDone(P("a"), [M("m", "playing", "abcd")])).toBe(false);
    expect(isDone(P("a", { status: "rest" }), [])).toBe(false);
  });
  it("doneAt is the latest of stop, last match and arrival", () => {
    expect(doneAt("a", 100, [M("m", "done", "abcd", { endedAt: 50 })])).toBe(100);
    expect(doneAt("a", 100, [M("m", "done", "abcd", { endedAt: 150 })])).toBe(150);
    expect(doneAt("a", 100, [], 170)).toBe(170);
  });
  it("TV says stopped and stops counting done players as waiting", () => {
    const i = { label: "", venue: "", mode: "timed", cap: 15, confirmed: 0, courts: [{ n: 1, open: true }], matches: [M("m", "ready", "abcd")], players: all("abcdef"), now: NOW };
    expect(displayState(i).counts.waiting).toBe(6);
    expect("stopped" in displayState(i)).toBe(false);
    expect(displayState({ ...i, stopped: true })).toMatchObject({ stopped: true, counts: { waiting: 4 } });
  });
});

describe("autoOut", () => {
  const d = M("m", "done", "abcd", { endedAt: 500 });
  it("Left uses its last event, then the last game's end", () => {
    expect(autoOut({ key: "a", status: "left", ev: [{ s: "left", at: 300 }, { s: "back", at: 400 }, { s: "left", at: 700 }], matches: [d], now: 900 })).toEqual({ at: 700, why: "left" });
    expect(autoOut({ key: "a", status: "left", matches: [d], now: 900 })).toEqual({ at: 500, why: "left" });
    expect(autoOut({ key: "z", status: "left", matches: [d], now: 900 })).toEqual({ at: 900, why: "left" });
  });
  it("done players leave when they became done; others at End", () => {
    expect(autoOut({ key: "a", status: "available", matches: [d], now: 900, stoppedAt: 450 })).toEqual({ at: 500, why: "done" });
    expect(autoOut({ key: "a", status: "available", matches: [d], now: 900 })).toEqual({ at: 900, why: "end" });
    expect(autoOut({ key: "a", status: "left", ev: [{ s: "left", at: 600 }], matches: [M("p", "playing", "abcd")], now: 900 })).toEqual({ at: 900, why: "end" });
  });
});

describe("manual matches", () => {
  it("stay in line on resume when levels or team mode don't fit, but not when a player is gone", () => {
    const m = M("m", "ready", "abcd", { manual: true, noTeams: false });
    expect(plan(all("abcd", { a: { lv: 1 }, b: { lv: 5 }, c: { lv: 0 } }), [m], false).cancel).toEqual([]);
    expect(plan(all("abcd", { a: { status: "left" } }), [m], false).cancel).toEqual(["m"]);
  });
});
