import { describe, expect, it } from "vitest";
import { DEFAULT_QS, endGameCounts, planTick, type QMatch, type QPlayer, type QSettings } from "./engine";

const MIN = 60000, T0 = 1_000_000 * MIN;
const P = (key: string, lv: number, x: Partial<QPlayer> = {}): QPlayer => ({ key, name: key, lv, pref: "near", status: "available", waitSince: T0 - 5 * MIN, frozen: 0, holdUntil: 0, games: 0, pairId: null, gs: 0, ...x });
const M = (id: string, status: QMatch["status"], court: number | null, ks: string[], x: Partial<QMatch> = {}): QMatch => ({ id, status, court, team1: ks.slice(0, 2), team2: ks.slice(2), tier: 1, formedAt: 1, ...x });
const courts = (n: number) => Array.from({ length: n }, (_, i) => ({ n: i + 1, open: true }));
const S = (x: Partial<QSettings> = {}): QSettings => ({ ...DEFAULT_QS, ...x });
const plan = (players: QPlayer[], matches: QMatch[] = [], settings = S(), n = 3, now = T0) => planTick({ players, matches, settings, openCourts: n, courts: courts(n), partnerCounts: {}, opponentCounts: {}, now });
const keys = (m: { team1: string[]; team2: string[] }) => [...m.team1, ...m.team2];

describe("courts don't sit idle", () => {
  it("fills a free court by loosening Within 1 level, even while another court is called", () => {
    const busy = ["q", "r", "s", "t"].map((k) => P(k, 3));
    const r = plan([...busy, P("a", 1), P("b", 2), P("c", 4), P("d", 4)], [M("1", "called", 1, ["q", "r", "s", "t"])]);
    expect(r.create).toHaveLength(1);
    expect(r.create[0]).toMatchObject({ tier: 2 });
  });
  it("never mixes Same level only with another level, and never Beginner with Advanced", () => {
    expect(plan([P("a", 3, { pref: "same", waitSince: T0 - 90 * MIN }), P("b", 4), P("c", 4), P("d", 4)]).create).toEqual([]);
    expect(plan([P("a", 1), P("b", 5), P("c", 3), P("d", 3)]).create).toEqual([]);
    const r = plan([P("a", 3, { pref: "same", waitSince: T0 - 90 * MIN }), P("b", 4), P("c", 4), P("d", 4), P("e", 3), P("f", 3), P("g", 3)]);
    expect(keys(r.create[0]!).sort()).toEqual(["a", "e", "f", "g"]);
  });
  it("partners in a group may be different levels", () => {
    const r = plan([P("a", 2, { pref: "same", pairId: "z", gs: 2 }), P("b", 4, { pairId: "z", gs: 2, pref: "any" }), P("c", 2), P("d", 2)]);
    expect(r.create).toHaveLength(1);
    expect([r.create[0]!.team1, r.create[0]!.team2].some((t) => t.includes("a") && t.includes("b"))).toBe(true);
  });
  it("makes one match per free court and calls them when auto-call is on", () => {
    const all = Array.from({ length: 14 }, (_, i) => P(`p${i}`, 3));
    const r = plan(all);
    expect(r.create.filter((c) => c.court != null).map((c) => c.court).sort()).toEqual([1, 2, 3]);
    expect(plan(all, [], S({ AUTO_CALL: false })).create.every((c) => c.court == null)).toBe(true);
  });
  it("calls a ready match to a free court, but not one whose call was cancelled or a court just freed", () => {
    const four = ["a", "b", "c", "d"], ps = four.map((k) => P(k, 3));
    expect(plan(ps, [M("1", "ready", null, four)]).call).toEqual([{ id: "1", court: 1 }]);
    expect(plan(ps, [M("1", "ready", null, four, { noAuto: true })]).call).toEqual([]);
    const done = [1, 2, 3].map((n) => M(`d${n}`, "done", n, ["w", "x", "y", "z"], { endedAt: T0 - 2000 }));
    expect(plan(ps, [M("1", "ready", null, four), ...done]).call).toEqual([]);
  });
  it("drops a ready match whose player is already on a court", () => {
    const ps = ["a", "b", "c", "d", "e", "f", "g"].map((k) => P(k, 3));
    expect(plan(ps, [M("1", "playing", 1, ["a", "b", "c", "d"]), M("2", "ready", null, ["d", "e", "f", "g"])]).cancel).toEqual(["2"]);
  });
});

describe("the same four don't keep playing together", () => {
  it("mixes two courts that finished together", () => {
    const a = ["a1", "a2", "a3", "a4"], b = ["b1", "b2", "b3", "b4"], done = [M("A", "done", 1, a, { endedAt: T0 - 5 * MIN }), M("B", "done", 2, b, { endedAt: T0 - 5 * MIN })];
    const r = plan([...a, ...b].map((k) => P(k, 3, { games: 1 })), done, S(), 2);
    r.create.forEach((m) => expect(keys(m).filter((k) => k.startsWith("a"))).toHaveLength(2));
  });
  it("repeats only when there is no one else", () => {
    const a = ["a1", "a2", "a3", "a4"];
    expect(plan(a.map((k) => P(k, 3)), [M("A", "done", 1, a, { endedAt: T0 - 5 * MIN })]).create).toHaveLength(1);
  });

  /** Runs a session: games last 10 to 14 minutes, the queue ticks every 5 seconds. */
  function simulate(players: QPlayer[], n: number, minutes: number) {
    let ms: QMatch[] = [], id = 0, idle = 0, checks = 0, seed = 7;
    const pc: Record<string, number> = {}, oc: Record<string, number> = {}, games: string[][] = [], ends: Record<string, number> = {};
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let t = T0; t < T0 + minutes * MIN; t += 5000) {
      for (const m of ms) if (m.status === "called") { m.status = "playing"; ends[m.id] = t + (10 + rnd() * 4) * MIN; }
      for (const m of ms) if (m.status === "playing" && t >= ends[m.id]!) {
        m.status = "done"; m.endedAt = t; games.push(keys(m).sort());
        keys(m).forEach((k) => { const p = players.find((x) => x.key === k)!; p.games++; p.waitSince = t; });
        const c = endGameCounts(m); Object.keys(c.pc).forEach((k) => { pc[k] = (pc[k] ?? 0) + 1; }); Object.keys(c.oc).forEach((k) => { oc[k] = (oc[k] ?? 0) + 1; });
      }
      const r = planTick({ players, matches: ms, settings: S(), openCourts: n, courts: courts(n), partnerCounts: pc, opponentCounts: oc, now: t });
      ms = ms.map((m) => (r.cancel.includes(m.id) ? { ...m, status: "cancelled" as const } : m));
      r.call.forEach((c) => { const m = ms.find((x) => x.id === c.id)!; m.status = "called"; m.court = c.court; });
      r.create.forEach((c) => ms.push({ id: `m${id++}`, status: c.court != null ? "called" : "ready", court: c.court ?? null, team1: c.team1, team2: c.team2, tier: c.tier, noTeams: c.noTeams, formedAt: t }));
      const on = ms.filter((m) => m.status === "called" || m.status === "playing").flatMap(keys);
      expect(new Set(on).size).toBe(on.length);
      checks++; if (on.length < n * 4) idle++;
    }
    const count: Record<string, number> = {}; games.forEach((g) => { count[g.join()] = (count[g.join()] ?? 0) + 1; });
    return { idle: idle / checks, games, maxSame: Math.max(...Object.values(count)), backToBack: games.filter((g, i) => games.slice(Math.max(0, i - 3), i).some((h) => h.join() === g.join())).length };
  }
  it("14 mixed players on 3 courts for 3 hours", () => {
    const ps = [2, 2, 3, 3, 3, 3, 3, 4, 4, 4, 4, 2, 3, 4].map((lv, i) => P(`p${i}`, lv));
    const r = simulate(ps, 3, 180);
    expect(r.idle).toBeLessThan(0.05);
    expect(r.backToBack).toBe(0);
    expect(r.maxSame).toBeLessThanOrEqual(3);
    expect(Math.max(...ps.map((p) => p.games)) - Math.min(...ps.map((p) => p.games))).toBeLessThanOrEqual(4);
  });
  it("14 players with wide levels and a same-level pair still fill the courts", () => {
    const ps = [1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 3, 2].map((lv, i) => P(`p${i}`, lv, i === 12 ? { pref: "same" } : {}));
    expect(simulate(ps, 3, 120).idle).toBeLessThan(0.15);
  });
});
