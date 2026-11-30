import { describe, expect, it } from "vitest";
import { awayOf, buildReport, buildReports, buildTrends, gradeOf, type ReportInput, type RunDoc, type SlotDoc } from "./openplayReport";
import { suggest, suggestTrends } from "./openplaySuggest";
import type { QMatch } from "./queue/engine";

const MIN = 60000, T0 = Date.parse("2026-11-24T18:00:00+08:00"), t = (m: number) => T0 + m * MIN, DK = "20261124";
const run = (x: Partial<RunDoc> = {}): RunDoc => ({ id: "r1", dateKey: DK, session: "E1", label: "Evening", status: "ended", activatedAt: T0, endedAt: t(120), courtLog: [{ at: T0, open: 2 }], courts: { 1: { open: true }, 2: { open: true } }, ...x });
const slot = (k: string, inn = 0, x: Partial<SlotDoc> = {}): SlotDoc => ({ key: `${DK}_E1_${k}`, name: k, session: "E1", cid: k, checkedIn: true, checkedInAt: t(inn), checkedOut: true, checkedOutAt: t(120), checkedOutAuto: "end", ...x });
const K = (k: string) => `${DK}_E1_${k}`;
let id = 0;
const game = (ks: string, s: number, e: number, x: Partial<QMatch> = {}): QMatch => ({ id: `m${id++}`, sessionId: "r1", status: "done", team1: [K(ks[0]!), K(ks[1]!)], team2: [K(ks[2]!), K(ks[3]!)], tier: 1, court: 1, formedAt: t(s), startedAt: t(s), endedAt: t(e), lv: Object.fromEntries([...ks].map((k) => [K(k), 3])), ...x });
const acc = (ks: string, x: Record<string, object> = {}) => [...ks].map((k) => ({ id: k, name: k, level: "Low Intermediate", ...x[k] }));
const input = (x: Partial<ReportInput>): ReportInput => ({ runs: [run()], slots: [..."abcd"].map((k) => slot(k)), matches: [], queue: {}, accounts: acc("abcdefghijklmnop"), now: t(5000), ...x });
const P = (r: ReturnType<typeof buildReport>, k: string) => r!.players.find((p) => p.key === K(k))!;

describe("buildReport players", () => {
  it("waits run from check-in and from the previous game; the time after the last game is separate", () => {
    const p = P(buildReport(input({ matches: [game("abcd", 10, 25), game("abcd", 45, 60)] })), "a");
    expect(p.waits.map((w) => w.ms / MIN)).toEqual([10, 20]);
    expect([p.games, p.courtMs / MIN, p.longestMs / MIN, p.avgWaitMs! / MIN, p.finalMs / MIN, p.firstWaitMs! / MIN]).toEqual([2, 30, 20, 15, 60, 10]);
  });
  it("rest and left time is not waiting, hold is", () => {
    const ev = (s: "rest" | "hold" | "left" | "back", m: number) => ({ s, at: t(m) });
    const i = (e: ReturnType<typeof ev>[]) => P(buildReport(input({ matches: [game("abcd", 30, 45)], queue: { [K("a")]: { ev: e } } })), "a").longestMs / MIN;
    expect(i([ev("rest", 5), ev("back", 20)])).toBe(15);
    expect(i([ev("left", 5), ev("back", 20)])).toBe(15);
    expect(i([ev("hold", 5), ev("back", 20)])).toBe(30);
  });
  it("an early check-in starts waiting at activation", () => {
    const p = P(buildReport(input({ slots: [..."abcd"].map((k) => slot(k, -40)), matches: [game("abcd", 10, 25)] })), "a");
    expect(p.longestMs / MIN).toBe(10);
    expect(p.in).toBe(t(-40));
  });
  it("a late arrival is judged by the time they were there", () => {
    const ks = "abcdefgh", r = buildReport(input({ slots: [...ks].map((k) => slot(k, "efgh".includes(k) ? 60 : 0)), matches: [game("abcd", 0, 15), game("abcd", 30, 45), game("abcd", 60, 75, { court: 1 }), game("abcd", 90, 105), game("efgh", 65, 80, { court: 2 }), game("efgh", 95, 110, { court: 2 })] }))!;
    expect(P(r, "e").expected).toBeCloseTo(2, 5);
    expect(P(r, "a").expected).toBeCloseTo(4, 5);
    expect(r.fairness).toBe(1);
  });
  it("cancelled and never started matches are not games", () => {
    const r = buildReport(input({ matches: [game("abcd", 10, 25), game("abcd", 30, 45, { status: "cancelled" }), game("abcd", 50, 65, { startedAt: null })] }))!;
    expect(r.games).toHaveLength(1);
  });
  it("a replaced player is not in the game", () => expect(P(buildReport(input({ slots: [..."abcde"].map((k) => slot(k)), matches: [game("abce", 10, 25)] })), "d").games).toBe(0));
  it("a player with no games has one long wait and it stays out of the average", () => {
    const r = buildReport(input({ slots: [..."abcde"].map((k) => slot(k)), matches: [game("abcd", 10, 25)] }))!;
    expect(P(r, "e").longestMs / MIN).toBe(120);
    expect(r.medianWaitMs! / MIN).toBe(10);
    expect(r.longest!.name).toBe("e");
  });
  it("departures: real, stayed to the end, and guessed", () => {
    const r = buildReport(input({ slots: [slot("a", 0, { checkedOutAt: t(50), checkedOutAuto: null }), slot("b"), slot("c", 0, { checkedOutAt: t(90), checkedOutAuto: "done" }), slot("d", 0, { checkedOut: false, checkedOutAt: null })], matches: [game("abcd", 10, 25)] }))!;
    expect(["a", "b", "c", "d"].map((k) => P(r, k).outKind)).toEqual(["out", "end", "done", "est"]);
    expect(P(r, "d").out).toBe(t(25));
    expect([r.stayed, r.est.out, r.first!.in]).toEqual([2, true, t(0)]);
  });
  it("time after matchmaking stopped is not waiting or present time", () => {
    const r = buildReport(input({ runs: [run({ stoppedAt: t(60) })], slots: [..."abcdefgh"].map((k) => slot(k, 0, { checkedOutAuto: "done" })), matches: [game("abcd", 10, 25), game("efgh", 55, 70, { court: 2 })] }))!;
    expect(P(r, "a").presentMs / MIN).toBe(60);
    expect(P(r, "a").finalMs / MIN).toBe(35);
    expect(P(r, "e").presentMs / MIN).toBe(70);
    expect(r.courtUse).toBeCloseTo((15 + 5) / 120, 5);
  });
  it("unusual lengths stay out of court time and typical length", () => {
    const r = buildReport(input({ matches: [game("abcd", 10, 11), game("abcd", 15, 30), game("abcd", 31, 100)] }))!;
    expect([r.unusual, r.medianGameMs! / MIN, P(r, "a").courtMs / MIN]).toEqual([2, 15, 15]);
  });
  it("a session ended twice is one report and the gap is nobody's wait", () => {
    const i = input({ runs: [run({ endedAt: t(40) }), run({ id: "r2", activatedAt: t(60), endedAt: t(120) })], matches: [game("abcd", 10, 30), game("abcd", 65, 80, { sessionId: "r2" })] });
    const R = buildReports(i);
    expect(R).toHaveLength(1);
    expect([R[0]!.checkedIn, R[0]!.games.length]).toEqual([4, 2]);
    expect(P(R[0]!, "a").waits[1]!.ms / MIN).toBe(15);
  });
  it("an old session with no new fields still reports, marked as estimates", () => {
    const r = buildReport(input({ runs: [run({ courtLog: undefined, activatedAt: undefined })], slots: [..."abcd"].map((k) => slot(k, 0, { checkedOut: false, checkedOutAt: null, checkedOutAuto: undefined })), matches: [game("abcd", 10, 25, { lv: undefined })] }))!;
    expect(r.est).toEqual({ out: true, rest: true, levels: true, courts: true });
    expect(r.grades.even).toBe(1);
  });
  it("live and never-ended sessions say so", () => {
    expect(buildReport(input({ runs: [run({ status: "active", endedAt: null })], slots: [..."abcd"].map((k) => slot(k, 0, { checkedOut: false, checkedOutAt: null })), now: t(30) }))).toMatchObject({ live: true, end: t(30) });
    expect(buildReport(input({ runs: [run({ status: "active", endedAt: null })] }))).toMatchObject({ live: false, neverEnded: true });
  });
  it("nothing to report is null", () => expect(buildReport(input({ slots: [] }))).toBeNull());
});

describe("levels, pairs, courts", () => {
  it("grades", () => {
    expect(gradeOf([3, 3], [3, 4], false).grade).toBe("even");
    expect(gradeOf([3, 3], [4, 4], false).grade).toBe("close");
    expect(gradeOf([2, 4], [3, 3], false).grade).toBe("close");
    expect(gradeOf([2, 2], [4, 3], false).grade).toBe("far");
    expect(gradeOf([1, 4], [2, 3], false).grade).toBe("far");
    expect(gradeOf([3, 3], [4, 4], true).grade).toBe("even");
    expect(gradeOf([3, 0], [4, 4], false).grade).toBe("unknown");
  });
  it("counts partners, opponents and repeats; next 4 only counts together", () => {
    const r = buildReport(input({ matches: [game("abcd", 10, 25, { grp: [[K("a"), K("b")].sort().join("__")] }), game("abcd", 30, 45, { noTeams: true })] }))!;
    expect(r.pairs.find((p) => p.a === "a" && p.b === "b")).toMatchObject({ together: 2, partners: 1, opponents: 0, grouped: 1 });
    expect(r.pairs.find((p) => p.a === "a" && p.b === "c")).toMatchObject({ together: 2, partners: 0, opponents: 1 });
    expect([r.repeatRate, P(r, "a").met]).toEqual([0.5, 3]);
  });
  it("court use follows the court log", () => {
    const r = buildReport(input({ runs: [run({ courtLog: [{ at: T0, open: 2 }, { at: t(60), open: 1 }] })], matches: [game("abcd", 0, 45), game("abcd", 60, 105)] }))!;
    expect(r.courtUse).toBeCloseTo(90 / 180, 5);
  });
  it("awayOf closes at a game start and at the end", () => expect(awayOf([{ s: "rest", at: 10 }, { s: "left", at: 50 }], [30], 0, 100)).toEqual([[10, 30], [50, 100]]));
});

describe("suggestions", () => {
  const ks = "abcdefghijkl", S = [...ks].map((k) => slot(k));
  const many = (n: number, f: (i: number) => Partial<QMatch> = () => ({})) => Array.from({ length: n }, (_, i) => game(["abcd", "efgh", "ijkl"][i % 3]!, i * 10, i * 10 + 10, { court: (i % 2) + 1, ...f(i) }));
  const has = (i: ReportInput, k: string) => suggest(buildReport(i)!)!.some((s) => s.id === k);
  it("needs 8 players and 8 games", () => {
    expect(suggest(buildReport(input({ slots: S, matches: many(7) }))!)).toBeNull();
    expect(suggest(buildReport(input({ slots: S.slice(0, 7), matches: many(9) }))!)).toBeNull();
    expect(suggest(buildReport(input({ slots: S, matches: many(8) }))!)).not.toBeNull();
  });
  it("missing level", () => {
    expect(has(input({ slots: S, matches: many(9), accounts: acc(ks, { a: { level: null } }) }), "nolevel")).toBe(true);
    expect(has(input({ slots: S, matches: many(9) }), "nolevel")).toBe(false);
  });
  it("far games at 20% of 10 or more", () => {
    const far = (n: number) => many(10, (i) => (i < n ? { lv: Object.fromEntries([...["abcd", "efgh", "ijkl"][i % 3]!].map((k, x) => [K(k), x ? 4 : 1])) } : {}));
    expect(has(input({ slots: S, matches: far(2) }), "far")).toBe(true);
    expect(has(input({ slots: S, matches: far(1) }), "far")).toBe(false);
  });
  it("busy courts with long waits, and mostly empty courts", () => {
    const two = (a: string, c: number, s: number) => game(a, s, s + 15, { court: c });
    const full = Array.from({ length: 8 }, (_, i) => [two(["abcd", "ijkl"][i % 2]!, 1, i * 15), two(["efgh", "mnop"][i % 2]!, 2, i * 15)]).flat(), sl = [..."abcdefghijklmnop"].map((k) => slot(k));
    expect(has(input({ slots: sl, matches: full }), "busy")).toBe(false); // exactly 15 min is not over the target
    expect(has(input({ runs: [run({ settings: { RELAX_1: 14 } })], slots: sl, matches: full }), "busy")).toBe(true);
    expect(has(input({ runs: [run({ courtLog: [{ at: T0, open: 4 }] })], slots: S, matches: many(9) }), "idle")).toBe(true);
    expect(has(input({ runs: [run({ courtLog: [{ at: T0, open: 2 }] })], slots: S, matches: many(9) }), "idle")).toBe(false); // never below 2 courts
  });
  it("player limit", () => {
    const sl = [..."abcdefghijklmnop"].map((k) => slot(k)), g = many(9), one = (c: number) => input({ runs: [run({ courtLog: [{ at: T0, open: c }] })], slots: sl, matches: g });
    expect(has(one(1), "limit")).toBe(true);
    expect(has(one(4), "limit")).toBe(false);
  });
  it("two or more players well under their games", () => {
    const g = Array.from({ length: 8 }, (_, i) => game("abcd", i * 15, i * 15 + 12)).concat(Array.from({ length: 6 }, (_, i) => game("efgh", i * 15, i * 15 + 12, { court: 2 })));
    expect(has(input({ slots: [..."abcdefghij"].map((k) => slot(k)), matches: g }), "few")).toBe(true);
    expect(has(input({ slots: [..."abcdefgh"].map((k) => slot(k)), matches: g }), "few")).toBe(false);
  });
  it("same level only and one level waiting longer", () => {
    const g = [...many(9), game("mnop", 90, 105)], sl = [...S, ...[..."mnop"].map((k) => slot(k))];
    expect(has(input({ slots: sl, matches: g, accounts: acc("abcdefghijklmnop", { m: { pref: "same" } }) }), "same")).toBe(true);
    expect(has(input({ slots: sl, matches: g }), "same")).toBe(false);
    const adv = Object.fromEntries([..."mnop"].map((k) => [k, { level: "Advanced" }]));
    expect(has(input({ slots: sl, matches: g, accounts: acc("abcdefghijklmnop", adv) }), "lvwait")).toBe(true);
  });
  it("slow turnover needs 8 gaps over 4 minutes", () => {
    const g = (gap: number) => Array.from({ length: 12 }, (_, i) => game(["abcd", "efgh", "ijkl"][i % 3]!, i * (6 + gap), i * (6 + gap) + 6));
    const i = (gap: number) => input({ runs: [run({ endedAt: t(200) })], slots: S.map((s) => ({ ...s, checkedOutAt: t(200) })), matches: g(gap) });
    expect(has(i(5), "turn")).toBe(true);
    expect(has(i(4), "turn")).toBe(false);
  });
  it("repeats over 30% with 12 players", () => {
    expect(has(input({ slots: S, matches: many(9) }), "repeat")).toBe(true);
    expect(has(input({ slots: S.slice(0, 11), matches: many(9) }), "repeat")).toBe(false);
  });
});

describe("trends", () => {
  const DAY = 864e5;
  const ses = (d: number, ks: string, x: Partial<ReportInput> = {}) => {
    const at = (m: number) => t(m) - d * DAY, sid = `S${d}`, k = (c: string) => `${DK}_E1_${c}`;
    return buildReport(input({ runs: [run({ id: sid, activatedAt: at(0), endedAt: at(120), courtLog: [{ at: at(0), open: 2 }] })], slots: [...ks].map((c) => slot(c, 0, { key: k(c), checkedInAt: at(0), checkedOutAt: at(120) })), matches: [game(ks.slice(0, 4), 10, 25, { sessionId: sid, startedAt: at(10), endedAt: at(25) })], ...x }))!;
  };
  it("regulars, new and slipping", () => {
    const R = [ses(50, "abcd"), ses(45, "abcd"), ses(40, "abcd"), ses(9, "efgh"), ses(5, "efgh"), ses(2, "efgh")], T = buildTrends(R, 60, t(200));
    expect(T.regulars.map((x) => x.id).sort()).toEqual([..."efgh"]);
    expect(T.slipping!.map((x) => x.id).sort()).toEqual([..."abcd"]);
    expect(T.fresh.map((x) => x.id).sort()).toEqual([..."efgh"]);
    expect(buildTrends(R, 30, t(200)).slipping).toBeNull();
    expect(buildTrends(R, 7, t(200))).toMatchObject({ freshKnown: false, fresh: [] });
  });
  it("pairs need 3 games over 2 sessions", () => {
    expect(buildTrends([ses(5, "abcd"), ses(2, "abcd")], 30, t(200)).pairs).toEqual([]);
    expect(buildTrends([ses(7, "abcd"), ses(5, "abcd"), ses(2, "abcd")], 30, t(200)).pairs[0]).toMatchObject({ together: 3, sessions: 3 });
  });
  it("left after a long wait and not back in 14 days", () => {
    const at = (m: number) => t(m) - 20 * DAY;
    const r = ses(20, "abcd", { slots: [..."abcd"].map((c) => slot(c, 0, { checkedInAt: at(0), checkedOutAt: c === "a" ? at(60) : at(120), checkedOutAuto: c === "a" ? null : "end" })) });
    const T = buildTrends([r], 30, t(200));
    expect(T.leftAfterWait).toMatchObject([{ id: "a", returned: false }]);
    expect(suggestTrends(T, t(200)).map((s) => s.id)).toContain("risk");
    expect(suggestTrends(buildTrends([r, ses(3, "abcd")], 30, t(200)), t(200)).map((s) => s.id)).not.toContain("risk");
  });
});
