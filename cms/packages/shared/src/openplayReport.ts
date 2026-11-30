/** Open Play report math: one session, and a range of sessions. Pure functions over what the queue already records. */
import { DEFAULT_QS, doneAt, LV_RANK, pairKey, type AutoOut, type QEvent, type QMatch, type QSettings } from "./queue/engine";
import { dateKey as dkOf } from "./dates";

const MIN = 60000, BUCKET = 15 * MIN;
type Time = number | { toMillis(): number } | null | undefined;
export const msOf = (t: Time): number | null => (typeof t === "number" ? t : t?.toMillis?.() ?? null);

export interface RunDoc { id: string; dateKey: string; session: string; label?: string; status: "active" | "ended"; activatedAt?: Time; endedAt?: Time; stoppedAt?: number | null; courts?: Record<string, { open: boolean }>; courtLog?: { at: number; open: number }[]; settings?: Partial<QSettings> }
export interface SlotDoc { key: string; name: string; session: string; cid?: string | null; handle?: string | null; guest?: boolean; checkedIn?: boolean; checkedInAt?: Time; checkedOut?: boolean; checkedOutAt?: Time; checkedOutAuto?: AutoOut | null }
export interface QueuePlayerDoc { status?: string; ev?: QEvent[]; pairId?: string | null }
export interface AcctDoc { id: string; name: string; reclubHandle?: string | null; level?: string | null; pref?: "same" | "near" | "any" }
export interface ReportInput { runs: RunDoc[]; slots: SlotDoc[]; matches: QMatch[]; queue: Record<string, QueuePlayerDoc>; accounts: AcctDoc[]; now: number }

/** out: checked out or left. end: stayed to the end. done: no more games after matchmaking stopped. est: guessed. live: still here. */
export type OutKind = "out" | "end" | "done" | "est" | "live";
export interface Wait { from: number; to: number; ms: number }
export interface RPlayer {
  key: string; person: string; regularId: string | null; name: string; lv: number; level: string | null; pref: "same" | "near" | "any";
  in: number; out: number; outKind: OutKind; games: number; courtMs: number; presentMs: number; restMs: number; firstWaitMs: number | null;
  avgWaitMs: number | null; longestMs: number; finalMs: number; share: number | null; expected: number | null; eligible: boolean; met: number; waits: Wait[]; reason: string | null; grouped: boolean; leftEarly: boolean;
}
export type Grade = "even" | "close" | "far" | "unknown";
export interface RGame { id: string; court: number | null; start: number; end: number; keys: string[]; teams: [string[], string[]]; noTeams: boolean; grade: Grade; gap: number | null; spread: number | null; lv: number[]; unusual: boolean; grp: boolean }
export interface Pair { a: string; b: string; names: [string, string]; together: number; partners: number; opponents: number; grouped: number; sessions: number }
export interface Bucket { at: number; players: number; courts: number; use: number; waitMs: number | null }
export interface LevelRow { level: string; lv: number; players: number; avgWaitMs: number | null }
export interface OpReport {
  id: string; dateKey: string; session: string; label: string; live: boolean; neverEnded: boolean; start: number; end: number; stoppedAt: number | null;
  players: RPlayer[]; games: RGame[]; checkedIn: number; avgGames: number; medianWaitMs: number | null; avgWaitMs: number | null; longest: RPlayer | null;
  medianGameMs: number | null; unusual: number; fairness: number | null; grades: Record<Grade, number>; evenShare: number | null; closeShare: number | null; farShare: number | null;
  levels: LevelRow[]; noLevel: string[]; farPlayers: { name: string; far: number; games: number }[]; levelMix: { at: number; counts: Record<string, number> }[];
  buckets: Bucket[]; courtUse: number | null; turnoverMs: number | null; turnoverN: number; first: RPlayer | null; last: RPlayer | null; stayed: number;
  pairs: Pair[]; repeatRate: number | null; target: number; timed: boolean; capMin: number; autoCall: boolean;
  est: { out: boolean; rest: boolean; levels: boolean; courts: boolean };
}

const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
export const median = (a: number[]): number | null => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
const mean = (a: number[]) => (a.length ? sum(a) / a.length : null);
const over = (a: number, b: number, c: number, d: number) => Math.max(0, Math.min(b, d) - Math.max(a, c));
const ALL_LEVELS = Object.keys(LV_RANK);

/** Rest and Left intervals from the recorded events. A game start also ends one. */
export function awayOf(ev: QEvent[], starts: number[], from: number, to: number): [number, number][] {
  const L = [...ev.map((e) => ({ at: e.at, away: e.s === "rest" || e.s === "left" })), ...starts.map((at) => ({ at, away: false }))].sort((a, b) => a.at - b.at);
  const out: [number, number][] = [];
  let open: number | null = null;
  for (const e of L) {
    if (e.away) open ??= e.at;
    else if (open != null) { out.push([open, e.at]); open = null; }
  }
  if (open != null) out.push([open, to]);
  return out.map(([a, b]): [number, number] => [Math.max(a, from), Math.min(b, to)]).filter(([a, b]) => b > a);
}

/** How well the levels of a game fit. */
export function gradeOf(t1: number[], t2: number[], noTeams: boolean): { grade: Grade; gap: number | null; spread: number | null } {
  const all = [...t1, ...t2];
  if (all.length < 4 || all.some((x) => !x)) return { grade: "unknown", gap: null, spread: null };
  const spread = Math.max(...all) - Math.min(...all), gap = noTeams ? null : Math.abs(sum(t1) - sum(t2));
  const at = (n: number) => spread <= n && (gap == null || gap <= n);
  return { grade: at(1) ? "even" : at(2) ? "close" : "far", gap, spread };
}

/** One session on one day. Returns null when nobody checked in and nothing was played. */
export function buildReport(i: ReportInput): OpReport | null {
  const runs = [...i.runs].sort((a, b) => (msOf(a.activatedAt) ?? 0) - (msOf(b.activatedAt) ?? 0));
  if (!runs.length) return null;
  const lastRun = runs.at(-1)!, S = { ...DEFAULT_QS, ...(lastRun.settings ?? {}) }, ids = new Set(runs.map((r) => r.id));
  const ms = i.matches.filter((m) => m.sessionId && ids.has(m.sessionId));
  const done = ms.filter((m) => m.startedAt && (m.status === "done" ? m.endedAt != null && m.endedAt > m.startedAt : false)).sort((a, b) => a.startedAt! - b.startedAt!);
  const slots = [...new Map(i.slots.filter((s) => s.session === lastRun.session && msOf(s.checkedInAt) != null && (s.checkedIn || s.checkedOut)).map((s) => [s.key, s])).values()];
  if (!slots.length && !done.length) return null;

  const live = runs.some((r) => r.status === "active") && lastRun.dateKey === dkOf(new Date(i.now)), neverEnded = !live && lastRun.status === "active";
  const ins = slots.map((s) => msOf(s.checkedInAt)!), start = msOf(runs[0]!.activatedAt) ?? Math.min(...ins, ...done.map((m) => m.startedAt!));
  const outs = slots.map((s) => msOf(s.checkedOutAt) ?? 0);
  const end = Math.max(start, live ? i.now : msOf(lastRun.endedAt) ?? Math.max(...outs, ...done.map((m) => m.endedAt!), start));
  const stoppedAt = lastRun.stoppedAt ?? null, playEnd = stoppedAt ? Math.min(stoppedAt, end) : end;
  const runSpans = runs.map((r, k): [number, number] => [msOf(r.activatedAt) ?? start, k === runs.length - 1 ? end : msOf(r.endedAt) ?? msOf(runs[k + 1]!.activatedAt) ?? end]);

  const byId = new Map(i.accounts.map((a) => [a.id, a])), byHandle = new Map(i.accounts.filter((a) => a.reclubHandle).map((a) => [a.reclubHandle!, a])), byName = new Map(i.accounts.map((a) => [a.name, a]));
  const acct = (s: SlotDoc) => (s.cid ? byId.get(s.cid) : undefined) ?? (s.handle ? byHandle.get(s.handle) : undefined) ?? byName.get(s.name);
  const gamesOf = new Map<string, QMatch[]>();
  done.forEach((m) => [...m.team1, ...m.team2].forEach((k) => gamesOf.set(k, [...(gamesOf.get(k) ?? []), m])));
  const unusualOf = (m: QMatch) => { const d = m.endedAt! - m.startedAt!; return d < 2 * MIN || d > 60 * MIN; };

  // ---- players
  const away = new Map<string, [number, number][]>(), activeTo = new Map<string, number>(), from0 = new Map<string, number>();
  let estOut = false;
  const players = slots.map((s): RPlayer => {
    const a = acct(s), G = gamesOf.get(s.key) ?? [], ci = msOf(s.checkedInAt)!, lastEnd = G.at(-1)?.endedAt ?? null, co = msOf(s.checkedOutAt), q = i.queue[s.key] ?? {}, ev = q.ev ?? [];
    let out: number, kind: OutKind;
    if (s.checkedOut && co != null) { out = co; kind = s.checkedOutAuto === "end" ? "end" : s.checkedOutAuto === "done" ? "done" : "out"; }
    else if (live) { const l = q.status === "left" ? [...ev].reverse().find((e) => e.s === "left")?.at : undefined; out = l ?? end; kind = l ? "out" : "live"; }
    else {
      const l = q.status === "left" ? [...ev].sort((x, y) => y.at - x.at).find((e) => e.s === "left")?.at : undefined;
      out = l ?? lastEnd ?? ci; kind = l ? "out" : "est"; if (!l) estOut = true;
    }
    out = Math.max(out, ci, lastEnd ?? 0);
    const begin = Math.min(out, Math.max(ci, start));
    const to = stoppedAt ? Math.max(begin, Math.min(out, doneAt(s.key, stoppedAt, ms, begin))) : out;
    const aw = awayOf(ev, G.map((m) => m.startedAt!), begin, to), awayIn = (x: number, y: number) => sum(aw.map(([p, r]) => over(x, y, p, r)));
    // time between two runs of the session is nobody's wait
    const gaps = runSpans.slice(1).map(([x], k): [number, number] => [runSpans[k]![1], x]).filter(([x, y]) => y > x);
    const off = (x: number, y: number) => awayIn(x, y) + sum(gaps.map(([p, r]) => Math.max(0, over(x, y, p, r) - awayIn(Math.max(x, p), Math.min(y, r)))));
    away.set(s.key, [...aw, ...gaps]); activeTo.set(s.key, to); from0.set(s.key, begin);
    const waits: Wait[] = [];
    let cur = begin;
    G.forEach((m) => { const st = m.startedAt!; if (st > cur) waits.push({ from: cur, to: st, ms: Math.max(0, st - cur - off(cur, st)) }); cur = Math.max(cur, m.endedAt!); });
    const tail = Math.max(0, to - cur - (to > cur ? off(cur, to) : 0)), restMs = off(begin, to), presentMs = Math.max(0, to - begin - restMs);
    const courtMs = sum(G.filter((m) => !unusualOf(m)).map((m) => m.endedAt! - m.startedAt!)), w = waits.map((x) => x.ms), regularId = a?.id ?? s.cid ?? (s.handle ? `@${s.handle}` : s.guest ? null : s.name);
    return {
      key: s.key, person: regularId ?? s.key, regularId: regularId ?? null, name: a?.name ?? s.name, lv: LV_RANK[a?.level ?? ""] ?? 0, level: a?.level ?? null, pref: a?.pref ?? "near", in: ci, out, outKind: kind,
      games: G.length, courtMs, presentMs, restMs, firstWaitMs: G.length ? w[0] ?? 0 : null, avgWaitMs: mean(w), longestMs: Math.max(0, ...w, ...(G.length ? [] : [presentMs])), finalMs: G.length ? tail : 0,
      share: presentMs ? Math.min(1, courtMs / presentMs) : null, expected: null, eligible: presentMs >= 30 * MIN && !!a?.level, met: 0, waits, reason: null, grouped: !!q.pairId, leftEarly: false,
    };
  });
  const byKey = new Map(players.map((p) => [p.key, p]));
  const elig = players.filter((p) => p.eligible), rate = sum(elig.map((p) => p.presentMs)) ? sum(elig.map((p) => p.games)) / sum(elig.map((p) => p.presentMs)) : 0;
  elig.forEach((p) => { p.expected = rate * p.presentMs; });
  const fairness = elig.length >= 8 && rate > 0 ? elig.filter((p) => Math.abs(p.games - p.expected!) <= 1).length / elig.length : null;

  // ---- games and levels
  let estLv = false;
  const games = done.map((m): RGame => {
    const keys = [...m.team1, ...m.team2], lvOf = (k: string) => { if (m.lv) return m.lv[k] ?? 0; estLv = true; return byKey.get(k)?.lv ?? 0; };
    const l1 = m.team1.map(lvOf), l2 = m.team2.map(lvOf);
    return { id: m.id, court: m.court, start: m.startedAt!, end: m.endedAt!, keys, teams: [m.team1, m.team2], noTeams: !!m.noTeams, ...gradeOf(l1, l2, !!m.noTeams), lv: [...l1, ...l2], unusual: unusualOf(m), grp: !!m.grp?.length };
  });
  const grades: Record<Grade, number> = { even: 0, close: 0, far: 0, unknown: 0 };
  games.forEach((g) => { grades[g.grade]++; });
  const graded = games.length - grades.unknown, pc = (n: number) => (graded ? n / graded : null);
  const levels = [...new Set(players.filter((p) => p.lv).map((p) => p.lv))].sort().map((lv): LevelRow => {
    const L = players.filter((p) => p.lv === lv);
    return { level: ALL_LEVELS[lv - 1]!, lv, players: L.length, avgWaitMs: mean(L.flatMap((p) => p.waits.map((w) => w.ms))) };
  });
  const farPlayers = players.map((p) => ({ name: p.name, far: games.filter((g) => g.grade === "far" && g.keys.includes(p.key)).length, games: p.games })).filter((x) => x.far).sort((a, b) => b.far - a.far || a.games - b.games).slice(0, 6);

  // ---- courts and time
  const log = runs.flatMap((r) => r.courtLog ?? []).sort((a, b) => a.at - b.at), nOpen = Object.values(lastRun.courts ?? {}).filter((c) => c.open).length || new Set(games.map((g) => g.court)).size;
  const inRun = (t: number) => runSpans.some(([a, b]) => t >= a && t < b);
  const courtsAt = (t: number) => (log.length ? (log.filter((x) => x.at <= t).at(-1) ?? log[0]!).open : nOpen);
  const openMs = (a: number, b: number) => { // open court time, minute by minute is plenty
    let s = 0;
    for (let t = a; t < b; t += MIN) { const d = Math.min(MIN, b - t); if (inRun(t + d / 2)) s += courtsAt(t + d / 2) * d; }
    return s;
  };
  const playMs = (a: number, b: number) => sum(games.map((g) => over(a, b, g.start, g.end)));
  const buckets: Bucket[] = [];
  const t0 = Math.floor(Math.min(start, ...ins) / BUCKET) * BUCKET;
  for (let t = t0; t < end && buckets.length < 96; t += BUCKET) {
    const mid = Math.min(t + BUCKET / 2, (Math.max(t, start) + Math.min(t + BUCKET, end)) / 2), a = Math.max(t, start), b = Math.min(t + BUCKET, playEnd), o = b > a ? openMs(a, b) : 0;
    buckets.push({ at: t, players: players.filter((p) => p.in <= mid && activeTo.get(p.key)! > mid && !away.get(p.key)!.some(([x, y]) => x <= mid && y > mid)).length, courts: inRun(mid) ? courtsAt(mid) : 0,
      use: o ? Math.min(1, playMs(a, b) / o) : 0, waitMs: median(players.flatMap((p) => p.waits.filter((w) => w.to >= t && w.to < t + BUCKET).map((w) => w.ms))) });
  }
  const openAll = playEnd > start ? openMs(start, playEnd) : 0;
  const waitingAt = (t: number) => players.filter((p) => p.waits.some((w) => w.from <= t && w.to > t) && !away.get(p.key)!.some(([x, y]) => x <= t && y > t)).length;
  const turns: number[] = [];
  [...new Set(games.map((g) => g.court))].forEach((c) => {
    const L = games.filter((g) => g.court === c);
    L.forEach((g, k) => { const n = L[k + 1]; if (n && n.start >= g.end && g.end < playEnd && runSpans.some(([a, b]) => g.end >= a && n.start <= b) && waitingAt(g.end + 1) >= 4) turns.push(n.start - g.end); });
  });
  const levelMix: OpReport["levelMix"] = [];
  for (let t = Math.floor(start / 3_600_000) * 3_600_000; t < end && levelMix.length < 24; t += 3_600_000) {
    const L = players.filter((p) => over(t, t + 3_600_000, p.in, activeTo.get(p.key)!) > 0), counts: Record<string, number> = {};
    L.forEach((p) => { const l = p.level ?? "No level"; counts[l] = (counts[l] ?? 0) + 1; });
    if (L.length) levelMix.push({ at: t, counts });
  }

  // ---- who plays together
  const pairs = new Map<string, Pair>(), met = new Map<string, Set<string>>(), name = (k: string) => byKey.get(k)?.name ?? "?", who = (k: string) => byKey.get(k)?.person ?? k;
  let repeats = 0, pairings = 0;
  done.forEach((m) => {
    const ks = [...m.team1, ...m.team2];
    ks.forEach((a, x) => ks.slice(x + 1).forEach((b) => {
      if (who(a) === who(b)) return;
      const id = pairKey(who(a), who(b)), swap = who(a) > who(b), old = pairs.get(id), p = old ?? { a: swap ? who(b) : who(a), b: swap ? who(a) : who(b), names: swap ? [name(b), name(a)] : [name(a), name(b)], together: 0, partners: 0, opponents: 0, grouped: 0, sessions: 1 };
      pairings++; if (old) repeats++;
      p.together++;
      if (!m.noTeams) { if (m.team1.includes(a) === m.team1.includes(b)) p.partners++; else p.opponents++; }
      if (m.grp?.includes(pairKey(a, b))) p.grouped++;
      pairs.set(id, p);
      (met.get(a) ?? met.set(a, new Set()).get(a)!).add(who(b)); (met.get(b) ?? met.set(b, new Set()).get(b)!).add(who(a));
    }));
  });
  players.forEach((p) => { p.met = met.get(p.key)?.size ?? 0; });

  // ---- session numbers
  const waits = players.flatMap((p) => p.waits.map((w) => w.ms)), avgWait = mean(waits), target = S.RELAX_1;
  const held = (k: string) => (i.queue[k]?.ev ?? []).some((e) => e.s === "hold");
  players.forEach((p) => {
    if (p.longestMs >= target * MIN) p.reason = !p.lv ? "No level" : p.pref === "same" ? "Same level only" : p.grouped || games.some((g) => g.grp && g.keys.includes(p.key)) ? "In a group" : players.filter((o) => o.lv === p.lv).length < 4 ? "Few players of this level" : held(p.key) ? "Was on hold" : null;
    p.leftEarly = p.outKind === "out" && p.out <= end - 30 * MIN && p.out < playEnd && Math.max(p.finalMs, p.games ? 0 : p.presentMs) >= target * MIN;
  });
  const longest = [...players].sort((a, b) => b.longestMs - a.longestMs)[0] ?? null, realOut = players.filter((p) => p.outKind !== "live").sort((a, b) => b.out - a.out);
  return {
    id: `${lastRun.dateKey}_${lastRun.session}`, dateKey: lastRun.dateKey, session: lastRun.session, label: lastRun.label ?? lastRun.session, live, neverEnded, start, end, stoppedAt,
    players: players.sort((a, b) => a.in - b.in), games, checkedIn: players.length, avgGames: players.length ? sum(players.map((p) => p.games)) / players.length : 0, medianWaitMs: median(waits), avgWaitMs: avgWait, longest: longest && longest.longestMs > 0 ? longest : null,
    medianGameMs: median(games.filter((g) => !g.unusual).map((g) => g.end - g.start)), unusual: games.filter((g) => g.unusual).length, fairness, grades, evenShare: pc(grades.even), closeShare: pc(grades.close), farShare: pc(grades.far),
    levels, noLevel: players.filter((p) => !p.lv).map((p) => p.name), farPlayers, levelMix, buckets, courtUse: openAll ? Math.min(1, playMs(start, playEnd) / openAll) : null, turnoverMs: median(turns), turnoverN: turns.length,
    first: players[0] ?? null, last: realOut[0] ?? null, stayed: players.filter((p) => p.outKind === "end" || p.outKind === "done").length,
    pairs: [...pairs.values()].sort((a, b) => b.together - a.together || b.partners - a.partners), repeatRate: pairings ? repeats / pairings : null, target, timed: S.GAME_MODE === "timed", capMin: S.CAP_MIN, autoCall: S.AUTO_CALL,
    est: { out: estOut, rest: !runs.some((r) => r.courtLog?.length), levels: estLv, courts: !log.length },
  };
}

/** Splits loaded documents into sessions (day + code) and builds each report, newest first. */
export function buildReports(i: ReportInput): OpReport[] {
  const by = new Map<string, RunDoc[]>();
  i.runs.forEach((r) => { const k = `${r.dateKey}_${r.session}`; by.set(k, [...(by.get(k) ?? []), r]); });
  return [...by.entries()].map(([k, runs]) => buildReport({ ...i, runs, slots: i.slots.filter((s) => s.key.startsWith(`${k}_`)) })).filter((r): r is OpReport => !!r).sort((a, b) => b.start - a.start);
}

export interface Regular { id: string; name: string; sessions: number; games: number; avgWaitMs: number | null; first: number; last: number; level: string | null }
export interface OpTrends {
  days: number; sessions: OpReport[]; people: number; games: number; avgGames: number; medianWaitMs: number | null; avgFairness: number | null; evenShare: number | null;
  fresh: Regular[]; regulars: Regular[]; slipping: Regular[] | null; freshKnown: boolean; leftAfterWait: { id: string; name: string; at: number; waitMs: number; returned: boolean }[]; pairs: Pair[];
}
/** The sessions of a date range together. `to` is the end of the range in ms. */
export function buildTrends(all: OpReport[], days: number, to: number): OpTrends {
  const sessions = [...all].sort((a, b) => a.start - b.start), DAY = 864e5, P = new Map<string, Regular & { waits: number[]; times: number[] }>();
  sessions.forEach((r) => {
    const seen = new Set<string>();
    r.players.forEach((p) => {
      if (!p.regularId) return;
      const x = P.get(p.regularId) ?? { id: p.regularId, name: p.name, sessions: 0, games: 0, avgWaitMs: null, first: r.start, last: r.start, level: p.level, waits: [], times: [] };
      if (!seen.has(p.regularId)) { x.sessions++; x.times.push(r.start); seen.add(p.regularId); }
      x.games += p.games; x.waits.push(...p.waits.map((w) => w.ms)); x.last = r.start; x.level = p.level; x.name = p.name;
      P.set(p.regularId, x);
    });
  });
  const L = [...P.values()].map((x) => ({ ...x, avgWaitMs: mean(x.waits) })), from = to - days * DAY, half = from + (days * DAY) / 2, byN = (a: Regular, b: Regular) => b.sessions - a.sessions || b.last - a.last;
  const clean = ({ waits: _w, times: _t, ...r }: (typeof L)[number]): Regular => r;
  const pairs = new Map<string, Pair>();
  sessions.forEach((r) => r.pairs.forEach((p) => {
    const id = pairKey(p.a, p.b), o = pairs.get(id);
    pairs.set(id, o ? { ...o, names: p.names, together: o.together + p.together, partners: o.partners + p.partners, opponents: o.opponents + p.opponents, grouped: o.grouped + p.grouped, sessions: o.sessions + 1 } : { ...p });
  }));
  const ratedN = sum(sessions.map((r) => r.grades.even + r.grades.close + r.grades.far));
  return {
    days, sessions, people: new Set(sessions.flatMap((r) => r.players.map((p) => p.person))).size, games: sum(sessions.map((r) => r.games.length)), avgGames: mean(sessions.flatMap((r) => r.players.map((p) => p.games))) ?? 0,
    medianWaitMs: median(sessions.flatMap((r) => r.players.flatMap((p) => p.waits.map((w) => w.ms)))), avgFairness: mean(sessions.flatMap((r) => (r.fairness == null ? [] : [r.fairness]))), evenShare: ratedN ? sum(sessions.map((r) => r.grades.even)) / ratedN : null,
    freshKnown: days >= 28, fresh: days >= 28 ? L.filter((x) => x.first >= to - 14 * DAY).sort((a, b) => b.first - a.first).map(clean) : [],
    regulars: L.filter((x) => x.times.filter((t) => t >= to - 30 * DAY).length >= 3).sort(byN).map(clean),
    slipping: days < 42 ? null : L.filter((x) => x.times.filter((t) => t < half).length >= 3 && x.last < to - 14 * DAY).sort(byN).map(clean),
    leftAfterWait: sessions.flatMap((r) => r.players.filter((p) => p.leftEarly && p.regularId).map((p) => ({ id: p.regularId!, name: p.name, at: r.start, waitMs: Math.max(p.finalMs, p.games ? 0 : p.presentMs), returned: (P.get(p.regularId!)?.last ?? 0) > r.start }))).reverse(),
    pairs: [...pairs.values()].filter((p) => p.together >= 3 && p.sessions >= 2).sort((a, b) => b.together - a.together || b.sessions - a.sessions),
  };
}
