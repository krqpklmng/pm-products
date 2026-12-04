import { describe, expect, it } from "vitest";
import { displayState, groupColors, leaderboard, newCalls, standings, tvCols, tvName, type DisplayCourt } from "./display";
import type { QMatch, QPlayer } from "./engine";

const NOW = 100 * 60000;
const P = (key: string, name: string, x: Partial<QPlayer> = {}): QPlayer => ({ key, name, lv: 3, level: "Novice", pref: "near", status: "available", waitSince: NOW - 10 * 60000, frozen: 0, holdUntil: 0, games: 0, pairId: null, gs: 0, ...x });

describe("TV display state", () => {
  it("names: full up to 20 characters", () => { expect(tvName(" Juan  dela Cruz")).toBe("Juan dela Cruz"); expect(tvName("Katrina Santos-Bautista")).toBe("Katrina Santos-Baut…"); expect(tvName("Mia")).toBe("Mia"); });
  it("leaderboard: wins, then fewer games, ties share a rank, unrecorded games skipped", () => {
    const M = (id: string, t1: string[], t2: string[], won: string[] | null): QMatch => ({ id, status: "done", court: 1, team1: t1, team2: t2, tier: 1, formedAt: 1, won });
    const ms = [M("1", ["a", "b"], ["c", "d"], ["a", "b"]), M("2", ["a", "c"], ["b", "e"], ["a", "c"]), M("3", ["a", "d"], ["b", "c"], null), M("4", ["e", "d"], ["b", "c"], ["b", "c"])];
    const b = leaderboard("Eve", ms, ["a", "b", "c", "d", "e"].map((k) => ({ key: k, name: k.toUpperCase(), avatar: k === "a" ? "https://x/a.webp" : null })));
    expect(b.games).toBe(3);
    expect(b.rows.map((r) => [r.n, r.w, r.g, r.r])).toEqual([["A", 2, 2, 1], ["B", 2, 3, 2], ["C", 2, 3, 2], ["D", 0, 2, 4], ["E", 0, 2, 4]]);
    expect(b.rows[0]!.a).toBe("https://x/a.webp");
  });
  it("courts, next matches, counts and levels", () => {
    const players = [P("a", "Ana Lim", { avatar: "https://x/a.webp" }), P("b", "Ben", { avatar: "data:image/png;base64,xx" }), P("c", "Cy"), P("d", "Di"), P("e", "Ed", { waitSince: NOW - 30 * 60000 }), P("f", "Fe"), P("g", "Gi"), P("h", "Ha"),
      P("i", "Ivy", { status: "rest", level: null }), P("j", "Jo", { status: "left" })];
    const matches: QMatch[] = [
      { id: "1", status: "playing", court: 2, team1: ["a", "b"], team2: ["c", "d"], tier: 1, formedAt: 1, startedAt: 50, mode: "timed", limit: 15 },
      { id: "2", status: "ready", court: null, team1: ["e", "f"], team2: ["g", "h"], tier: 1, formedAt: 2 },
    ];
    const s = displayState({ label: "Evening 1", venue: "PKL", mode: "timed", cap: 15, confirmed: 12, courts: [{ n: 1, open: true }, { n: 2, open: true }, { n: 3, open: false }], matches, players, now: NOW });
    expect(s.courts.map((c) => [c.n, c.status])).toEqual([[1, "free"], [2, "playing"]]);
    expect(s.courts[1]).toMatchObject({ t1: [{ n: "Ana Lim", l: "Novice", a: "https://x/a.webp" }, { n: "Ben", a: null }], startedAt: 50, limit: 15 });
    expect(s.next[0]!.waitFrom).toBe(NOW - 15 * 60000);
    expect(s.counts).toEqual({ confirmed: 12, checkedIn: 10, playing: 4, waiting: 4, resting: 1, left: 1 });
    expect(s.levels).toEqual({ Novice: 8, none: 1 });
  });
  it("groups get their own color; ungrouped players get none", () => {
    expect(groupColors([{ pairId: "ab" }, { pairId: "ba" }, { pairId: null }, { pairId: "ab" }])).toEqual({ ab: 3, ba: 4 });
    const ps = [P("a", "Ana", { pairId: "ab", gs: 2 }), P("b", "Ben", { pairId: "ab", gs: 2 }), P("c", "Cy"), P("d", "Di")];
    const s = displayState({ label: "", venue: "", mode: "timed", cap: 15, confirmed: 4, courts: [], players: ps, now: NOW, matches: [{ id: "1", status: "ready", court: null, team1: ["a", "b"], team2: ["c", "d"], tier: 1, formedAt: 1 }] });
    expect([...s.next[0]!.t1, ...s.next[0]!.t2].map((p) => p.g)).toEqual([3, 3, null, null]);
  });
  it("court columns", () => {
    expect([2, 4, 6].map((n) => tvCols(n, "auto", 1400, 850))).toEqual([2, 2, 3]);
    expect([1, 3, 5].map((n) => tvCols(n, "rows", 1, 1))).toEqual([1, 2, 3]);
    expect([2, 3, 4, 5].map((n) => tvCols(n, "auto", 1920, 1080))).toEqual([2, 1, 2, 1]);
  });
});

describe("newCalls (TV call pop-up)", () => {
  const C = (n: number, status: DisplayCourt["status"], calledAt: number | null): DisplayCourt => ({ n, closing: false, status, t1: [], t2: [], noTeams: false, startedAt: null, calledAt, mode: null, limit: null });
  it("first snapshot shows nothing", () => { expect(newCalls(null, [C(1, "called", 5)])).toEqual([]); });
  it("free to called is new; same calledAt is not", () => {
    expect(newCalls([C(1, "free", null)], [C(1, "called", 5)]).map((c) => c.n)).toEqual([1]);
    expect(newCalls([C(1, "called", 5)], [C(1, "called", 5)])).toEqual([]);
  });
  it("call again (new calledAt) is new; called to playing is not", () => {
    expect(newCalls([C(1, "called", 5)], [C(1, "called", 9)]).map((c) => c.n)).toEqual([1]);
    expect(newCalls([C(1, "called", 5)], [C(1, "playing", 5)])).toEqual([]);
  });
  it("several at once come in court order", () => {
    expect(newCalls([C(3, "free", null), C(1, "free", null)], [C(3, "called", 7), C(1, "called", 7)]).map((c) => c.n)).toEqual([1, 3]);
  });
});

describe("standings (Queue page)", () => {
  const M = (id: string, t1: string[], t2: string[], won: string[] | null, status: QMatch["status"] = "done"): QMatch => ({ id, status, court: 1, team1: t1, team2: t2, tier: 1, formedAt: 1, won });
  const ps = ["a", "b", "c", "d", "e"].map((k) => ({ key: k, name: k.toUpperCase() + " Player", level: "Novice", status: k === "e" ? "left" : "available" }));
  it("wins, losses, win %, ties share a rank; no-result and unfinished games count for nobody", () => {
    const s = standings([M("1", ["a", "b"], ["c", "d"], ["a", "b"]), M("2", ["a", "c"], ["b", "e"], ["b", "e"]), M("3", ["a", "d"], ["b", "c"], null), M("4", ["a", "b"], ["c", "d"], null, "playing")], ps);
    expect(s).toMatchObject({ games: 2, noResult: 1 });
    expect(s.rows.map((r) => [r.key, r.w, r.l, r.pct, r.r])).toEqual([["b", 2, 0, 100, 1], ["e", 1, 0, 100, 2], ["a", 1, 1, 50, 3], ["d", 0, 1, 0, 4], ["c", 0, 2, 0, 5]]);
    expect(s.rows.find((r) => r.key === "e")!.left).toBe(true);
  });
  it("same wins: fewer games ranks higher; same wins and games share a rank", () => {
    const s = standings([M("1", ["a", "b"], ["c", "d"], ["a", "b"]), M("2", ["c", "d"], ["a", "e"], ["c", "d"])], ps);
    expect(s.rows.map((r) => [r.key, r.r])).toEqual([["b", 1], ["a", 2], ["c", 2], ["d", 2], ["e", 5]]);
  });
});
