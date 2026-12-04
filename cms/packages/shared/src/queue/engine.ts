/** Open Play queue engine — a faithful port of V1's matchmaking (qValid, qCost, qBestSplit, qBuild, qTick). Pure functions. */
export type QStatus = "available" | "rest" | "hold" | "left";
export interface QPlayer {
  key: string; name: string; lv: number; pref: "same" | "near" | "any"; status: QStatus;
  waitSince: number; frozen: number; holdUntil: number; games: number; pairId: string | null; gs: number;
  avatar?: string | null; cid?: string | null; level?: string | null;
  /** Leaves after the game they play next (or are playing now). */
  lastGame?: boolean;
}
export interface QSettings {
  TEAM_MODE: "teams" | "next4"; GAME_MODE: "timed" | "open"; CAP_MIN: number; READY_DEPTH: number | null; GAMES_W: number;
  RELAX_1: number; RELAX_2: number; HOLD_MAX_MIN: number; STARVE_MIN: number; W_TEAM: number; W_SPREAD: number; W_PARTNER: number; W_OPP: number; W_PRIO: number;
  /** Calls the next match to a free court by itself; staff still start the game. */
  AUTO_CALL: boolean; W_TOGETHER: number; W_REPEAT: number;
}
export const DEFAULT_QS: QSettings = { TEAM_MODE: "teams", GAME_MODE: "timed", CAP_MIN: 15, READY_DEPTH: null, GAMES_W: 3, RELAX_1: 15, RELAX_2: 25, HOLD_MAX_MIN: 5, STARVE_MIN: 30, W_TEAM: 10, W_SPREAD: 4, W_PARTNER: 5, W_OPP: 1, W_PRIO: 0.5, AUTO_CALL: true, W_TOGETHER: 3, W_REPEAT: 25 };
/** A court waits this long after a game before the next match is called, so an ended game can be undone. */
export const FREE_GRACE = 8000;
export const PREF_GAP = { same: 0, near: 1, any: 3 } as const;
export interface QMatch { id: string; status: "ready" | "called" | "playing" | "done" | "cancelled"; team1: string[]; team2: string[]; tier: number; noTeams?: boolean; court: number | null; formedAt: number; calledAt?: number | null; startedAt?: number | null; endedAt?: number | null; mode?: string; limit?: number; sessionId?: string; noAuto?: boolean;
  /** Level ranks and grouped pairs when the game started, for reports. */
  lv?: Record<string, number>; grp?: string[];
  /** Made by staff picking 4 players: kept in line on resume even if levels or team mode don't fit. */
  manual?: boolean;
  /** Keys of the players who won, when Record results is on. Null or missing: no result. */
  won?: string[] | null }

export const pairKey = (a: string, b: string) => [a, b].sort().join("__");
export const waitMin = (p: QPlayer, now: number) => ((p.status === "rest" ? 0 : now - p.waitSince) + p.frozen) / 60000;
export const isHard = (ps: QPlayer[]) => Math.max(...ps.map((p) => p.lv)) - Math.min(...ps.map((p) => p.lv)) >= 4;

export function isValid(ps: QPlayer[], now: number, S: QSettings) {
  if (isHard(ps)) return false;
  for (const a of ps) {
    const w = waitMin(a, now), g = a.pref === "same" ? 0 : Math.min(3, PREF_GAP[a.pref] + (w >= S.RELAX_1 ? 1 : 0) + (w >= S.RELAX_2 ? 1 : 0));
    for (const o of ps) if (o !== a && !mates(a, o) && Math.abs(a.lv - o.lv) > g) return false;
  }
  return true;
}
/** Players who asked to be grouped accept each other's level. */
const mates = (a: QPlayer, b: QPlayer) => !!a.pairId && a.pairId === b.pairId;
/** Used to fill an idle court: Within 1 level may stretch, Same level only never does. */
export const isLoose = (ps: QPlayer[]) => !isHard(ps) && ps.every((a) => a.pref !== "same" || ps.every((o) => o === a || mates(a, o) || o.lv === a.lv));

export interface QCtx { S: QSettings; P: Record<string, number>; pc: Record<string, number>; oc: Record<string, number>; now: number;
  /** Games each pair shared this session, and each player's latest finished match. */
  together: Record<string, number>; last: Record<string, string> }
/** Priority = minutes waited + a nudge toward players with fewer games than average. */
export function ctxOf(all: QPlayer[], S: QSettings, pc: Record<string, number>, oc: Record<string, number>, now: number, history: QMatch[] = []): QCtx {
  const live = all.filter((p) => p.status !== "left"), avg = live.length ? live.reduce((s, p) => s + p.games, 0) / live.length : 0, P: Record<string, number> = {};
  live.forEach((p) => { P[p.key] = waitMin(p, now) + S.GAMES_W * Math.max(-2, Math.min(2, avg - p.games)); });
  const together: Record<string, number> = {}, last: Record<string, string> = {};
  history.filter((m) => m.status === "done").sort((a, b) => (a.endedAt ?? 0) - (b.endedAt ?? 0)).forEach((m) => {
    const ks = [...m.team1, ...m.team2];
    ks.forEach((k, i) => { last[k] = m.id; for (let j = i + 1; j < ks.length; j++) { const pk = pairKey(k, ks[j]!); together[pk] = (together[pk] ?? 0) + 1; } });
  });
  return { S, P, pc, oc, now, together, last };
}
/** How many of these players come straight from the same match. A group counts once. */
export function overlap(ps: QPlayer[], X: Pick<QCtx, "last">) {
  const by: Record<string, Set<string>> = {};
  ps.forEach((p) => { const m = X.last[p.key]; if (m) (by[m] ??= new Set()).add(p.pairId ?? p.key); });
  return Math.max(0, ...Object.values(by).map((s) => s.size));
}
function repeatCost(ps: QPlayer[], X: QCtx) {
  let n = 0;
  ps.forEach((a, i) => { for (let j = i + 1; j < ps.length; j++) if (!mates(a, ps[j]!)) n += X.together[pairKey(a.key, ps[j]!.key)] ?? 0; });
  return X.S.W_TOGETHER * n + X.S.W_REPEAT * Math.max(0, overlap(ps, X) - 1);
}

function cost(t1: QPlayer[], t2: QPlayer[], X: QCtx, seedKey: string) {
  const { S, pc, oc, P } = X, all = [...t1, ...t2], s1 = t1[0]!.lv + t1[1]!.lv, s2 = t2[0]!.lv + t2[1]!.lv, lv = all.map((p) => p.lv);
  let opp = 0;
  t1.forEach((a) => t2.forEach((b) => { opp += oc[pairKey(a.key, b.key)] ?? 0; }));
  return repeatCost(all, X) + S.W_TEAM * Math.abs(s1 - s2) + S.W_SPREAD * (Math.max(...lv) - Math.min(...lv))
    + S.W_PARTNER * ((pc[pairKey(t1[0]!.key, t1[1]!.key)] ?? 0) + (pc[pairKey(t2[0]!.key, t2[1]!.key)] ?? 0)) + S.W_OPP * opp
    - S.W_PRIO * all.filter((p) => p.key !== seedKey).reduce((s, p) => s + (P[p.key] ?? 0), 0);
}
const SPLITS = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]] as const;
export interface Built { t1: QPlayer[]; t2: QPlayer[]; cost: number; noTeams?: boolean; tier?: number }

function bestSplit(ps: QPlayer[], X: QCtx, seedKey: string): Built | null {
  let best: Built | null = null;
  for (const [a, b] of SPLITS) {
    const t1 = a.map((i) => ps[i]!), t2 = b.map((i) => ps[i]!), side = (k: QPlayer) => (t1.includes(k) ? 1 : 2);
    if (ps.some((p, i) => ps.some((o, j) => j > i && p.pairId && p.gs === 2 && p.pairId === o.pairId && side(p) !== side(o)))) continue;
    const c = cost(t1, t2, X, seedKey);
    if (!best || c < best.cost) best = { t1, t2, cost: c };
  }
  return best;
}
function noTeam(ps: QPlayer[], X: QCtx, seedKey: string): Built {
  const lv = ps.map((p) => p.lv);
  return { t1: ps.slice(0, 2), t2: ps.slice(2), noTeams: true, cost: repeatCost(ps, X) + X.S.W_SPREAD * (Math.max(...lv) - Math.min(...lv)) - X.S.W_PRIO * ps.filter((p) => p.key !== seedKey).reduce((s, p) => s + (X.P[p.key] ?? 0), 0) };
}

/** Best match of 4 from the pool. Tier 1 obeys play preferences; tier 2 stretches them to fill an idle court. maxOverlap limits players coming from one match. */
export function buildMatch(pool: QPlayer[], X: QCtx, tier: 1 | 2, maxOverlap = 4): Built | null {
  const ok = (ps: QPlayer[]) => (tier === 1 ? isValid(ps, X.now, X.S) : isLoose(ps));
  const by: Record<string, QPlayer[]> = {};
  pool.forEach((p) => { if (p.pairId) (by[p.pairId] ??= []).push(p); });
  const units: { ps: QPlayer[]; P: number }[] = [], seen = new Set<string>();
  pool.forEach((p) => {
    if (p.pairId && by[p.pairId]!.length >= 2) { if (!seen.has(p.pairId)) { seen.add(p.pairId); units.push({ ps: by[p.pairId]!, P: 0 }); } }
    else units.push({ ps: [p], P: 0 });
  });
  units.forEach((u) => { u.P = u.ps.reduce((s, p) => s + (X.P[p.key] ?? 0), 0) / u.ps.length; });
  units.sort((a, b) => b.P - a.P);
  for (const seed of units) {
    if (seed.ps.length > 4 || !ok(seed.ps)) continue;
    const cand = units.filter((u) => u !== seed && u.ps.length + seed.ps.length <= 4 && ok([...seed.ps, ...u.ps])).slice(0, 14), need = 4 - seed.ps.length, combos: (typeof units)[] = [];
    const rec = (i: number, acc: typeof units, sz: number) => {
      if (sz === need) { combos.push(acc); return; }
      if (sz > need) return;
      for (let j = i; j < cand.length; j++) rec(j + 1, [...acc, cand[j]!], sz + cand[j]!.ps.length);
    };
    rec(0, [], 0);
    let best: Built | null = null;
    for (const c of combos) {
      const ps = [...seed.ps, ...c.flatMap((u) => u.ps)];
      if (ps.length !== 4) continue;
      if (!ok(ps) || overlap(ps, X) > maxOverlap) continue;
      const r = X.S.TEAM_MODE === "next4" ? noTeam(ps, X, seed.ps[0]!.key) : bestSplit(ps, X, seed.ps[0]!.key);
      if (r && (!best || r.cost < best.cost)) best = r;
    }
    if (best) return { ...best, tier };
  }
  return null;
}

/** Players who keep a match from being played: gone, resting, on hold, or on a court in another match. */
export function matchShort(m: Pick<QMatch, "id" | "team1" | "team2">, players: Pick<QPlayer, "key" | "status">[], matches: Pick<QMatch, "id" | "status" | "team1" | "team2">[]): string[] {
  return [...m.team1, ...m.team2].filter((k) => players.find((p) => p.key === k)?.status !== "available"
    || matches.some((x) => x.id !== m.id && (x.status === "called" || x.status === "playing") && [...x.team1, ...x.team2].includes(k)));
}
/** With matchmaking stopped, a player in no remaining match has no more games. */
export const isDone = (p: Pick<QPlayer, "key" | "status">, matches: Pick<QMatch, "status" | "team1" | "team2">[]) =>
  p.status === "available" && !matches.some((m) => ["ready", "called", "playing"].includes(m.status) && [...m.team1, ...m.team2].includes(p.key));
/** When that player became done: at the stop, at the end of their last match, or on arrival, whichever is latest. */
export const doneAt = (key: string, stoppedAt: number, matches: Pick<QMatch, "team1" | "team2" | "endedAt">[], from = 0) =>
  Math.max(stoppedAt, from, ...matches.filter((m) => [...m.team1, ...m.team2].includes(key)).map((m) => m.endedAt ?? 0));

/** One queue step (run by the leader device): what to release, cancel and create. */
export function planTick(i: { players: QPlayer[]; matches: QMatch[]; settings: QSettings; openCourts: number; courts?: { n: number; open: boolean; closing?: boolean }[]; partnerCounts: Record<string, number>; opponentCounts: Record<string, number>; now: number; stopped?: boolean }) {
  const { now, settings: S } = i;
  const players = i.players.map((p) => ({ ...p }));
  const pm = Object.fromEntries(players.map((p) => [p.key, p]));
  const releaseHolds = players.filter((p) => p.status === "hold" && p.holdUntil && now >= p.holdUntil).map((p) => { p.status = "available"; return p.key; });
  const active = i.matches.filter((m) => ["ready", "called", "playing"].includes(m.status));
  const cancel: string[] = [], onCourt = new Set(active.filter((m) => m.status !== "ready").flatMap((m) => [...m.team1, ...m.team2]));
  const X = ctxOf(players, S, i.partnerCounts, i.opponentCounts, now, i.matches);
  // a player who left, rests, is on hold or checked out in a match that hasn't started: put the best available player in their place
  const replace: { id: string; out: string; in: string; team1: string[]; team2: string[]; tier: number; called: boolean }[] = [];
  if (!i.stopped) for (const m0 of active.filter((x) => x.status === "ready" || x.status === "called")) {
    let m = m0;
    const gone = (k: string) => pm[k]?.status !== "available" || active.some((x) => x.id !== m0.id && x.status !== "ready" && [...x.team1, ...x.team2].includes(k));
    const outs = [...m.team1, ...m.team2].filter(gone);   // includes players no longer checked in
    if (!outs.length) continue;
    const mine: typeof replace = [];
    for (const out of outs) {
      const r = rankReplacements(m, out, players, active.map((x) => (x.id === m.id ? m : x)), X)[0];
      if (!r) break;
      mine.push({ id: m.id, out, in: r.p.key, team1: r.team1, team2: r.team2, tier: r.tier, called: m.status === "called" });
      m = { ...m, team1: r.team1, team2: r.team2, tier: r.tier };
    }
    if (mine.length === outs.length) { replace.push(...mine); active[active.indexOf(m0)] = m; }
    else cancel.push(m0.id);
  }
  // matchmaking stopped: keep every lined-up match, staff fill or discard the incomplete ones
  const hold = new Set(i.stopped ? active.filter((m) => m.status === "ready" && matchShort(m, players, active).length).map((m) => m.id) : []);
  if (!i.stopped) for (const m of active.filter((x) => x.status === "ready" && !cancel.includes(x.id) && !replace.some((y) => y.id === x.id))) {
    const ps = [...m.team1, ...m.team2].map((k) => pm[k]);
    if (ps.some((p) => !p || p.status !== "available" || onCourt.has(p.key)) || (!m.manual && (ps.some((p) => !p!.lv) || (m.tier === 1 ? !isValid(ps as QPlayer[], now, S) : !isLoose(ps as QPlayer[])) || !!m.noTeams !== (S.TEAM_MODE === "next4")))) cancel.push(m.id);
  }
  const live = active.filter((m) => !cancel.includes(m.id));
  const used = new Set(live.flatMap((m) => [...m.team1, ...m.team2]));
  const pool = players.filter((p) => p.status === "available" && p.lv && !used.has(p.key));
  // courts with no match on them that can take a new one
  const courts = i.courts ?? Array.from({ length: i.openCourts }, (_, k) => ({ n: k + 1, open: true })), taken = new Set(live.filter((m) => m.status !== "ready").map((m) => m.court));
  const free = courts.filter((c) => c.open && !("closing" in c && c.closing) && !taken.has(c.n)).map((c) => c.n);
  const rested = free.filter((n) => !i.matches.some((m) => m.status === "done" && m.court === n && now - (m.endedAt ?? 0) < FREE_GRACE));
  const call: { id: string; court: number }[] = [];
  if (S.AUTO_CALL) live.filter((m) => m.status === "ready" && !m.noAuto && !hold.has(m.id)).sort((a, b) => a.formedAt - b.formedAt).forEach((m) => { const n = rested[call.length]; if (n != null) call.push({ id: m.id, court: n }); });
  if (i.stopped) return { releaseHolds, cancel, replace, create: [] as { team1: string[]; team2: string[]; tier: number; noTeams: boolean; court?: number }[], call };
  const left = rested.slice(call.length);
  const depth = S.READY_DEPTH || Math.ceil(i.openCourts / 2) || 1, waiting = live.filter((m) => m.status === "ready").length - call.length;
  // matches needed now for idle courts, then a few lined up ahead
  const need = Math.max(0, free.length - call.length - (S.AUTO_CALL ? live.filter((m) => m.status === "ready" && !m.noAuto).length - call.length : waiting));
  const create: { team1: string[]; team2: string[]; tier: number; noTeams: boolean; court?: number }[] = [];
  while (pool.length >= 4 && (create.length < need || waiting + Math.max(0, create.length - need) < depth)) {
    // an idle court takes fresh faces first, then looser levels, then a repeat; lining up ahead waits for fresh faces
    const now_ = create.length < need;
    const r: Built | null = buildMatch(pool, X, 1, 2) ?? (now_ ? buildMatch(pool, X, 2, 2) ?? buildMatch(pool, X, 1) ?? buildMatch(pool, X, 2) : null);
    if (!r) break;
    const keys = [...r.t1, ...r.t2].map((p) => p.key);
    create.push({ team1: r.t1.map((p) => p.key), team2: r.t2.map((p) => p.key), tier: r.tier ?? 1, noTeams: !!r.noTeams, ...(S.AUTO_CALL && now_ && left.length ? { court: left.shift()! } : {}) });
    keys.forEach((k) => pool.splice(pool.findIndex((p) => p.key === k), 1));
  }
  return { releaseHolds, cancel, replace, create, call };
}

export interface Replacement { p: QPlayer; team1: string[]; team2: string[]; tier: 1 | 2; recent: boolean; wait: number; games: number; levelGap: number | null; partner: { name: string; times: number } | null }
/** Who can take `out`'s place in a match, best first (V1 qReplace): level fit, not just played, then the engine's cost. Grouped players and players in another match are skipped. */
export function rankReplacements(m: Pick<QMatch, "team1" | "team2" | "noTeams">, out: string, players: QPlayer[], matches: QMatch[], X: QCtx): Replacement[] {
  const pm = Object.fromEntries(players.map((p) => [p.key, p]));
  const used = new Set(matches.filter((x) => ["ready", "called", "playing"].includes(x.status)).flatMap((x) => [...x.team1, ...x.team2]));
  const L: (Replacement & { cost: number })[] = [];
  for (const r of players) {
    if (r.status !== "available" || !r.lv || r.pairId || used.has(r.key)) continue;
    const swap = (t: string[]) => t.map((k) => (k === out ? r : pm[k])), a = swap(m.team1), b = swap(m.team2), all = [...a, ...b];
    if (all.length !== 4 || all.some((p) => !p)) continue;
    const t1 = a as QPlayer[], t2 = b as QPlayer[], ps = [...t1, ...t2];
    if (!isLoose(ps)) continue;
    const w = waitMin(r, X.now), mate = (t1.includes(r) ? t1 : t2).find((p) => p !== r)!;
    L.push({ p: r, team1: t1.map((p) => p.key), team2: t2.map((p) => p.key), tier: isValid(ps, X.now, X.S) ? 1 : 2, recent: r.games > 0 && w < 3, wait: Math.round(w), games: r.games,
      levelGap: m.noTeams ? null : Math.abs(t1[0]!.lv + t1[1]!.lv - t2[0]!.lv - t2[1]!.lv), partner: m.noTeams ? null : { name: mate.name, times: X.pc[pairKey(r.key, mate.key)] ?? 0 }, cost: cost(t1, t2, X, "") });
  }
  return L.sort((x, y) => x.tier - y.tier || Number(x.recent) - Number(y.recent) || x.cost - y.cost).map(({ cost: _c, ...x }) => x);
}

/** Partner/opponent count increments when a game ends (V1 qEnd). */
export function endGameCounts(m: Pick<QMatch, "team1" | "team2" | "noTeams">, sign = 1) {
  const pc: Record<string, number> = {}, oc: Record<string, number> = {};
  if (!m.noTeams) {
    [m.team1, m.team2].forEach((t) => { pc[pairKey(t[0]!, t[1]!)] = sign; });
    m.team1.forEach((a) => m.team2.forEach((c) => { oc[pairKey(a, c)] = sign; }));
  }
  return { pc, oc };
}

export const LV_RANK: Record<string, number> = { Beginner: 1, Novice: 2, "Low Intermediate": 3, "High Intermediate": 4, Advanced: 5 };
export interface PaidSlot { name: string; session: string; checkedIn?: boolean; checkedOut?: boolean; cid?: string | null; handle?: string | null; avatar?: string | null; checkedInAt?: number | { toMillis(): number } | null; [k: string]: unknown }
/** Rest, hold, left and back times, for reports. */
export interface QEvent { s: "rest" | "hold" | "left" | "back"; at: number }
export interface QueueDoc { lastGame?: boolean; status?: QStatus; waitSince?: number; frozenWaitMs?: number; holdUntil?: number; games?: number; pairId?: string | null; ev?: QEvent[] }
interface RosterAccount { id: string; name: string; reclubHandle?: string | null; level?: string | null; pref?: "same" | "near" | "any"; avatar?: string | null }

export type AutoOut = "left" | "done" | "end";
/** Check-out time for a player still checked in when the session ends. */
export function autoOut(i: { key: string; status: QStatus; ev?: QEvent[]; matches: QMatch[]; now: number; stoppedAt?: number | null; from?: number }): { at: number; why: AutoOut } {
  const mine = i.matches.filter((m) => [...m.team1, ...m.team2].includes(i.key)), from = i.from ?? 0;
  if (mine.some((m) => m.status === "playing")) return { at: i.now, why: "end" };
  if (i.status === "left") {
    const ev = [...(i.ev ?? [])].sort((a, b) => b.at - a.at).find((e) => e.s === "left")?.at;
    const last = Math.max(0, ...mine.filter((m) => m.status === "done").map((m) => m.endedAt ?? 0));
    return { at: Math.max(from, Math.min(i.now, ev ?? (last || i.now))), why: "left" };
  }
  if (i.stoppedAt && isDone({ key: i.key, status: i.status }, mine)) return { at: Math.min(i.now, doneAt(i.key, i.stoppedAt, mine, from)), why: "done" };
  return { at: i.now, why: "end" };
}

/** Checked-in players of a session, as the queue sees them (V1 qPlayers). Sorted by waiting time. */
export function roster(paid: Record<string, PaidSlot>, queue: Record<string, QueueDoc>, customers: RosterAccount[], session: string, now: number): QPlayer[] {
  const L = Object.entries(paid).filter(([, v]) => v.session === session && v.checkedIn).map(([key, v]): QPlayer => {
    const c = customers.find((x) => x.id === v.cid) ?? customers.find((x) => v.handle && x.reclubHandle === v.handle) ?? customers.find((x) => x.name === v.name);
    const q = queue[key] ?? {}, at = v.checkedInAt, ci = typeof at === "number" ? at : at?.toMillis?.() ?? now;
    return { key, name: v.name, avatar: c?.avatar ?? v.avatar ?? null, cid: c?.id ?? null, level: c?.level ?? null, lv: LV_RANK[c?.level ?? ""] ?? 0, pref: c?.pref ?? "near",
      ...(q.lastGame ? { lastGame: true } : {}), status: q.status ?? "available", waitSince: q.waitSince ?? ci, frozen: q.frozenWaitMs ?? 0, holdUntil: q.holdUntil ?? 0, games: q.games ?? 0, pairId: q.pairId ?? null, gs: 0 };
  });
  const gc: Record<string, number> = {};
  L.forEach((p) => { if (p.pairId && p.status !== "left") gc[p.pairId] = (gc[p.pairId] ?? 0) + 1; });
  L.forEach((p) => { p.gs = p.pairId ? gc[p.pairId] ?? 0 : 0; if (p.gs < 2) p.pairId = null; });
  return L.sort((a, b) => a.waitSince - b.waitSince);
}
