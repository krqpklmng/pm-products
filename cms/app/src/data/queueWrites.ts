import { arrayUnion, doc, increment, serverTimestamp, Timestamp, writeBatch, type WriteBatch } from "firebase/firestore";
import { autoOut, courtMove, ctxOf, manualTier, recallPlan, type RecallMode, DEFAULT_QS, dateKey, displayState, leaderboard, endGameCounts, isDone, matchShort, opKey, pairKey, planTick, rankReplacements, roster, waitMin, type QMatch, type QPlayer, type QSettings, type Replacement } from "@pm/shared";
import { toast } from "@pm/ui";
import { auth, db } from "@/firebase/init";
import { col, ref, useLive } from "./live";
import { nCourts } from "./bookings";
import { useOP, type CourtState } from "./openplay";
import { qEv, qLog, qSet } from "./opWrites";

const me = () => auth.currentUser?.uid ?? "demo";
const meName = () => useLive.getState().staffName || auth.currentUser?.email?.split("@")[0] || "";
const T = () => useLive.getState().tenant!;
const send = (b: WriteBatch, what: string) => b.commit().catch((e: Error) => toast(`${what} didn't save: ${e.message}`, "error"));
export const LEADER_TTL = 45_000;

export const settingsOf = (): QSettings => ({ ...DEFAULT_QS, ...(useOP.getState().active?.settings ?? {}) });
export function courtsOf(): (CourtState & { n: number })[] {
  const c = useOP.getState().active?.courts ?? { 1: { open: true }, 2: { open: true }, 3: { open: true }, 4: { open: true } };
  return Object.keys(c).map(Number).sort((a, b) => a - b).map((n) => ({ n, ...c[n]! }));
}
export const liveMatches = (): QMatch[] => { const { matches, active } = useOP.getState(); return matches.filter((m) => m.sessionId === active?.id && ["ready", "called", "playing"].includes(m.status)); };
export const stoppedAt = () => useOP.getState().active?.stoppedAt ?? null;
/** Players a lined-up match is missing. Only matters while matchmaking is stopped; otherwise such a match is replaced. */
export const shortOf = (m: QMatch, P = players()) => (stoppedAt() && m.status !== "playing" ? matchShort(m, P, liveMatches()) : []);
export const players = (now = Date.now()): QPlayer[] => {
  const { paid, queue, active } = useOP.getState();
  return active ? roster(paid, queue, useLive.getState().customers, active.session, now) : [];
};
export const isLeader = (now = Date.now()) => { const a = useOP.getState().active; return !!a && a.leader?.uid === me() && now - (a.leader.at ?? 0) < LEADER_TTL; };
export const leaderBusy = (now = Date.now()) => { const a = useOP.getState().active; return !!a?.leader && a.leader.uid !== me() && now - (a.leader.at ?? 0) < LEADER_TTL ? a.leader.name || "Another device" : null; };

/** Only one device runs the queue at a time (V1 qGuard). */
export function guard(): boolean {
  if (!useOP.getState().active) return false;
  if (isLeader()) return true;
  const other = leaderBusy();
  toast(other ? `${other} is running the queue. Tap Run queue on this device first.` : "Tap Run queue on this device first.", "error");
  return false;
}
export function takeLead() {
  const a = useOP.getState().active; if (!a) return;
  const b = writeBatch(db); b.set(ref(T(), "openPlayActive", a.id), { leader: { uid: me(), name: meName(), at: Date.now() } }, { merge: true }); send(b, "Queue");
}
export function heartbeat() {
  const a = useOP.getState().active;
  if (!a || a.leader?.uid !== me()) return;
  const b = writeBatch(db); b.set(ref(T(), "openPlayActive", a.id), { leader: { uid: me(), name: a.leader.name || meName(), at: Date.now() } }, { merge: true }); b.commit().catch(() => {});
}
export function names(m: Pick<QMatch, "team1" | "team2" | "noTeams">, P = players()) {
  const n = (k: string) => P.find((p) => p.key === k)?.name ?? "?";
  return m.noTeams ? [...m.team1, ...m.team2].map(n).join(", ") : `${m.team1.map(n).join(" / ")} vs ${m.team2.map(n).join(" / ")}`;
}

let lock = false;
/** Leader-only step: release holds, cancel stale ready matches, form new ones (V1 qTick). */
export function tick() {
  const a = useOP.getState().active;
  if (!a || !isLeader() || lock) return;
  const now = Date.now(), P = players(now);
  const r = planTick({ players: P, matches: useOP.getState().matches.filter((m) => m.sessionId === a.id), settings: settingsOf(), openCourts: courtsOf().filter((c) => c.open).length, courts: courtsOf(), partnerCounts: a.partnerCounts ?? {}, opponentCounts: a.opponentCounts ?? {}, now, stopped: !!a.stoppedAt });
  if (!r.releaseHolds.length && !r.cancel.length && !r.replace.length && !r.create.length && !r.call.length) return;
  const b = writeBatch(db), t = T();
  r.releaseHolds.forEach((k) => qSet(b, k, { status: "available", holdUntil: 0, ...qEv("back", now) }));
  r.cancel.forEach((id) => b.update(ref(t, "queueMatches", id), { status: "cancelled", endedAt: now }));
  // several players out of one match come as several steps; the last one has the final teams
  const fin = new Map(r.replace.map((x) => [x.id, x]));
  fin.forEach((x) => b.update(ref(t, "queueMatches", x.id), { team1: x.team1, team2: x.team2, tier: x.tier, relaxed: x.tier === 2, ...(x.called ? { calledAt: now } : {}) }));
  const nm = (k: string) => P.find((p) => p.key === k)?.name ?? "?", why: Record<string, string> = { left: "left", rest: "is resting", hold: "is on hold" };
  r.replace.forEach((x) => { const o = P.find((p) => p.key === x.out); qLog(b, `Auto-replaced ${nm(x.out)} with ${nm(x.in)} ${x.called ? `on court ${useOP.getState().matches.find((m) => m.id === x.id)?.court}. Called again` : "in a lined-up match"} (${nm(x.out)} ${o ? why[o.status] ?? "is in another game" : "checked out"})`); });
  let slot = now;
  r.call.forEach((c) => { b.update(ref(t, "queueMatches", c.id), { status: "called", court: c.court, calledAt: now }); qLog(b, `Called to court ${c.court}: ${names(useOP.getState().matches.find((m) => m.id === c.id)!, P)} (auto)`); });
  r.create.forEach(({ court, ...m }) => {
    b.set(doc(col(t, "queueMatches")), { dateKey: dateKey(), sessionId: a.id, status: court ? "called" : "ready", court: court ?? null, ...m, relaxed: m.tier === 2, formedAt: slot++, calledAt: court ? now : null, startedAt: null, endedAt: null });
    if (court) qLog(b, `Called to court ${court}: ${names(m, P)} (auto)`);
  });
  lock = true;
  send(b, "Queue");
  setTimeout(() => { lock = false; }, 700);
}

export function call(n: number, match?: QMatch) {
  if (!guard()) return;
  const act = liveMatches(), m = match ?? act.filter((x) => x.status === "ready" && !shortOf(x).length).sort((a, b) => a.formedAt - b.formedAt)[0];
  if (!m) return toast("No ready match yet.", "error");
  if (shortOf(m).length) return toast("Replace the missing player first.", "error");
  if (act.some((x) => x.court === n && x.status !== "ready")) return toast(`Court ${n} is busy.`, "error");
  const b = writeBatch(db); b.update(ref(T(), "queueMatches", m.id), { status: "called", court: n, calledAt: Date.now() }); qLog(b, `Called to court ${n}: ${names(m)}`); send(b, "Call");
  toast(`Called to court ${n}`, "ok", () => { const u = writeBatch(db); u.update(ref(T(), "queueMatches", m.id), { status: "ready", court: null, calledAt: null, noAuto: true }); send(u, "Undo"); });
}
/** Move the game on court `from` to court `to`, or swap if `to` has a game. Players and timers go with it. */
export function moveCourt(from: number, to: number, isUndo = false) {
  if (!guard()) return;
  const cs = courtsOf(), up = courtMove(liveMatches(), from, to), dest = cs.find((c) => c.n === to);
  if (!dest?.open) return toast(`Court ${to} isn't open.`, "error");
  if (!up.length) return toast(`Court ${from} has no game.`, "error");
  const b = writeBatch(db), a = useOP.getState().active!;
  up.forEach((u) => b.update(ref(T(), "queueMatches", u.id), { court: u.court }));
  // A closing court left empty by a move closes now; it would otherwise wait for a game that never ends there.
  const shut = up.length === 1 && cs.find((c) => c.n === from)?.closing;
  if (shut) b.set(ref(T(), "openPlayActive", a.id), { courts: { [from]: { open: false, closing: false } }, courtLog: arrayUnion({ at: Date.now(), open: cs.filter((c) => c.open).length - 1 }) }, { merge: true });
  const msg = up.length === 2 ? `Swapped court ${from} and court ${to}` : `Moved court ${from} to court ${to}`;
  qLog(b, msg); send(b, "Move court");
  toast(msg, "ok", shut || isUndo ? undefined : () => moveCourt(to, from, true));
}

export function start(m: QMatch) {
  if (!guard()) return;
  if (shortOf(m).length) return toast("Replace the missing player first.", "error");
  const S = settingsOf(), b = writeBatch(db), ps = players().filter((p) => [...m.team1, ...m.team2].includes(p.key));
  const grp = ps.flatMap((p, i) => ps.slice(i + 1).filter((o) => p.pairId && p.pairId === o.pairId).map((o) => pairKey(p.key, o.key)));
  b.update(ref(T(), "queueMatches", m.id), { status: "playing", startedAt: Date.now(), mode: S.GAME_MODE, limit: S.CAP_MIN, lv: Object.fromEntries(ps.map((p) => [p.key, p.lv])), grp }); qLog(b, `Started court ${m.court}`); send(b, "Start");
}
/** won: keys of the winners when Record results is on; null for no result. */
export function end(m: QMatch, thenCall = false, won: string[] | null = null) {
  if (!guard()) return;
  const a = useOP.getState().active!, now = Date.now(), P = players(now), pm = Object.fromEntries(P.map((p) => [p.key, p])), keys = [...m.team1, ...m.team2], b = writeBatch(db), t = T();
  const prev = keys.map((k) => ({ k, waitSince: pm[k]?.waitSince ?? now, games: pm[k]?.games ?? 0, status: pm[k]?.status ?? "available", lastGame: !!pm[k]?.lastGame }));
  // a player on their last game leaves now
  keys.forEach((k) => { const p = pm[k]; if (p) qSet(b, k, { status: p.status === "left" || p.lastGame ? "left" : "available", waitSince: now, games: p.games + 1, ...(p.lastGame ? { lastGame: false, ...qEv("left", now) } : {}) }); });
  b.update(ref(t, "queueMatches", m.id), { status: "done", endedAt: now, won });
  const inc = (sign: number) => { const { pc, oc } = endGameCounts(m, sign); const f = (o: Record<string, number>) => Object.fromEntries(Object.keys(o).map((k) => [k, increment(sign)])); return { partnerCounts: f(pc), opponentCounts: f(oc) }; };
  const cs = courtsOf().find((c) => c.n === m.court);
  b.set(ref(t, "openPlayActive", a.id), { ...inc(1), ...(cs?.closing ? { courts: { [m.court!]: { open: false, closing: false } }, courtLog: arrayUnion({ at: now, open: courtsOf().filter((c) => c.open).length - 1 }) } : {}) }, { merge: true });
  qLog(b, `Ended court ${m.court}: ${names(m, P)}`); send(b, "End game");
  toast(`Game ended on court ${m.court}`, "ok", () => {
    const busy = new Set(liveMatches().filter((x) => x.status !== "ready").flatMap((x) => [...x.team1, ...x.team2]));
    if (liveMatches().some((x) => x.court === m.court && x.status !== "ready") || keys.some((k) => busy.has(k))) return toast("A new match was already called, so this game can't be reopened.", "error");
    const u = writeBatch(db); prev.forEach((p) => qSet(u, p.k, { waitSince: p.waitSince, games: p.games, status: p.status, ...(p.lastGame ? { lastGame: true, ...qEv("back", Date.now()) } : {}) }));
    u.update(ref(t, "queueMatches", m.id), { status: "playing", endedAt: null, won: null }); u.set(ref(t, "openPlayActive", a.id), inc(-1), { merge: true }); send(u, "Undo");
  });
  if (thenCall && m.court) setTimeout(() => call(m.court!), 500);
}
/** Re-announces a called match: a new calledAt makes the TV show its pop-up again. */
/** Puts the standings on the TV for 20 seconds (the queue device publishes them). */
export function showStandingsOnTv() {
  if (!guard()) return;
  const b = writeBatch(db); b.update(ref(T(), "openPlayActive", useOP.getState().active!.id), { boardUntil: Date.now() + 20_000 }); qLog(b, "Standings shown on the TV"); send(b, "Show on TV");
  toast("Standings are on the TV for 20 seconds", "ok");
}
export function callAgain(m: QMatch) {
  if (!guard() || m.status !== "called") return;
  const b = writeBatch(db); b.update(ref(T(), "queueMatches", m.id), { calledAt: Date.now() }); qLog(b, `Called again to court ${m.court}: ${names(m)}`); send(b, "Call again");
  toast(`Called again to court ${m.court}`, "ok");
}
export function uncall(m: QMatch) { if (!guard()) return; const b = writeBatch(db); b.update(ref(T(), "queueMatches", m.id), { status: "ready", court: null, calledAt: null, noAuto: true }); send(b, "Undo call"); }
export function discard(m: QMatch) {
  if (!guard() || !window.confirm("Discard this match? The players go back to the pool.")) return;
  const b = writeBatch(db); b.update(ref(T(), "queueMatches", m.id), { status: "cancelled", endedAt: Date.now() }); send(b, "Discard");
}

/** Ranked stand-ins for a player in a match that hasn't started. */
export function replacements(m: QMatch, out: string): Replacement[] {
  const a = useOP.getState().active, now = Date.now(), P = players(now);
  return a ? rankReplacements(m, out, P, liveMatches(), ctxOf(P, settingsOf(), a.partnerCounts ?? {}, a.opponentCounts ?? {}, now)) : [];
}
export function replacePlayer(id: string, out: string, key: string): boolean {
  if (!guard()) return false;
  // re-check against the latest queue: the match may have started or the player been picked meanwhile
  const m = liveMatches().find((x) => x.id === id), P = players(), nm = (k: string) => P.find((p) => p.key === k)?.name ?? "?";
  const r = m && m.status !== "playing" && [...m.team1, ...m.team2].includes(out) ? replacements(m, out).find((x) => x.p.key === key) : undefined;
  if (!m || !r) { toast("The queue changed. Pick again.", "error"); return false; }
  const b = writeBatch(db);
  b.update(ref(T(), "queueMatches", id), { team1: r.team1, team2: r.team2, tier: r.tier, relaxed: r.tier === 2 });
  qLog(b, `Replaced ${nm(out)} with ${r.p.name}`); send(b, "Replace");
  return true;
}

/** Ends the live session: games in progress count as played, called and lined-up matches are cancelled, and the TV clears. */
export function endActiveSession() {
  const a = useOP.getState().active; if (!a) return;
  const t = T(), now = Date.now(), P = players(now), pm = Object.fromEntries(P.map((p) => [p.key, p])), L = liveMatches(), b = writeBatch(db);
  const pc: Record<string, number> = {}, oc: Record<string, number> = {};
  L.forEach((m) => {
    if (m.status !== "playing") return void b.update(ref(t, "queueMatches", m.id), { status: "cancelled", endedAt: now });
    b.update(ref(t, "queueMatches", m.id), { status: "done", endedAt: now });
    [...m.team1, ...m.team2].forEach((k) => { const p = pm[k]; if (p) qSet(b, k, { games: p.games + 1, waitSince: now }); });
    const c = endGameCounts(m); Object.keys(c.pc).forEach((k) => { pc[k] = (pc[k] ?? 0) + 1; }); Object.keys(c.oc).forEach((k) => { oc[k] = (oc[k] ?? 0) + 1; });
  });
  // everyone still checked in leaves: at the time they left or had no more games, or now
  const { paid, queue, matches } = useOP.getState(), mine = matches.filter((m) => m.sessionId === a.id);
  stillIn().forEach((p) => {
    const q = queue[p.key], o = autoOut({ key: p.key, status: q?.status ?? "available", ev: q?.ev, matches: mine, now, stoppedAt: a.stoppedAt, from: paid[p.key]?.checkedInAt?.toMillis() });
    b.update(ref(t, "openPlayPaid", p.key), { checkedOut: true, checkedOutAt: Timestamp.fromMillis(o.at), checkedOutBy: me(), checkedOutAuto: o.why });
    qSet(b, p.key, { status: "left", ...(o.why === "left" ? {} : qEv("left", o.at)) });
  });
  const inc = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, n]) => [k, increment(n)]));
  b.set(ref(t, "openPlayActive", a.id), { status: "ended", endedAt: serverTimestamp(), endedBy: me(), partnerCounts: inc(pc), opponentCounts: inc(oc) }, { merge: true });
  // the board stays on the TV until the next session takes over the display; games still playing have no result
  const board = useOP.getState().cfg.recordResults ? leaderboard(a.label, mine, P) : null;
  b.set(ref(t, "public", "display"), { v: 1, active: false, at: now, ...(board?.rows.length ? { board } : {}) });
  qLog(b, "Session ended");
  send(b, "End session");
}
/** Players of the live session not checked out yet. */
export const stillIn = () => { const { active, paid } = useOP.getState(); return active ? Object.values(paid).filter((p) => p.session === active.session && p.checkedIn && !p.checkedOut) : []; };
/** Stops or resumes forming matches. Lined-up, called and playing matches go on. */
export function stopMatchmaking(on: boolean) {
  if (!guard()) return;
  const b = writeBatch(db); b.set(ref(T(), "openPlayActive", useOP.getState().active!.id), { stoppedAt: on ? Date.now() : null }, { merge: true });
  qLog(b, on ? "Matchmaking stopped" : "Matchmaking resumed"); send(b, "Matchmaking");
}
export const doneNow = (p: QPlayer) => !!stoppedAt() && isDone(p, liveMatches());

/** Fields that bring a Rest or Hold player back to the queue (same as their "Back in queue" button). */
const backFields = (p: QPlayer, now: number) => ({ ...(p.status === "rest" ? { status: "available", waitSince: now } : { status: "available", holdUntil: 0 }), ...qEv("back", now) });

/** Stopped matchmaking: cancel lined-up (and called) matches; "all" also brings Rest/Hold back. Undo restores the matches. */
export function recall(mode: RecallMode) {
  if (!guard()) return;
  const now = Date.now(), P = players(now), L = liveMatches(), r = recallPlan(L, P, mode), was = L.filter((m) => r.cancel.includes(m.id));
  if (!r.cancel.length && !r.back.length) return;
  const b = writeBatch(db);
  r.cancel.forEach((id) => b.update(ref(T(), "queueMatches", id), { status: "cancelled", endedAt: now }));
  P.filter((p) => r.back.includes(p.key)).forEach((p) => qSet(b, p.key, backFields(p, now)));
  const msg = mode === "all" ? `Recalled ${r.players} players` : `${r.cancel.length} match${r.cancel.length === 1 ? "" : "es"} cancelled`;
  qLog(b, msg); send(b, "Cancel or recall");
  // Called matches come back as lined up, so no court is taken twice; Rest/Hold players stay in the queue.
  toast(msg, "ok", was.length ? () => { const u = writeBatch(db); was.forEach((m) => u.update(ref(T(), "queueMatches", m.id), { status: "ready", court: null, calledAt: null, endedAt: null, noAuto: m.status === "called" ? true : !!m.noAuto })); send(u, "Undo"); } : undefined);
}

/** Staff-picked match of 4 (first 2 = team 1), first in line. Rest/Hold players go back in the queue. */
export function manualMatch(keys: string[]) {
  if (!guard() || keys.length !== 4) return;
  const now = Date.now(), P = players(now), ps = keys.map((k) => P.find((p) => p.key === k)), busy = new Set(liveMatches().flatMap((m) => [...m.team1, ...m.team2]));
  if (ps.some((p) => !p || p.status === "left" || busy.has(p.key))) return toast("A picked player is already in a match or left.", "error");
  const b = writeBatch(db), t = T(), m = doc(col(t, "queueMatches")), tier = manualTier(ps as QPlayer[]);
  ps.forEach((p) => { if (p!.status !== "available") qSet(b, p!.key, backFields(p!, now)); });
  // formedAt far in the past puts manual matches ahead of every auto match, in the order they were made.
  b.set(m, { dateKey: dateKey(), sessionId: useOP.getState().active!.id, status: "ready", court: null, team1: keys.slice(0, 2), team2: keys.slice(2), tier, noTeams: false, manual: true, relaxed: tier === 2, formedAt: now - 1e12, calledAt: null, startedAt: null, endedAt: null });
  qLog(b, `Match made by hand: ${names({ team1: keys.slice(0, 2), team2: keys.slice(2), noTeams: false }, P)}`); send(b, "Make a match");
  toast("Match added as Next #1", "ok", () => { const u = writeBatch(db); u.update(m, { status: "cancelled", endedAt: Date.now() }); send(u, "Undo"); });
}

export type QAction = "rest" | "hold" | "left" | "back" | "last" | "notlast";
export function setStatus(key: string, st: QAction) {
  if (!guard()) return;
  const p = players().find((x) => x.key === key); if (!p) return;
  const now = Date.now(), S = settingsOf(), b = writeBatch(db);
  if (st === "last" || st === "notlast") {
    if (p.status !== "available") return;
    qSet(b, key, { lastGame: st === "last" }); qLog(b, `${p.name}: ${st === "last" ? "last game" : "last game cancelled"}`); send(b, "Player");
    return;
  }
  if (p.lastGame) qSet(b, key, { lastGame: false });   // any other status change cancels last game
  if (p.status === "available" || p.status === "hold") {
    if (st === "rest") qSet(b, key, { status: "rest", frozenWaitMs: Math.round(waitMin(p, now) * 60000), restSince: now, holdUntil: 0, ...qEv(st, now) });
    else if (st === "hold") qSet(b, key, { status: "hold", holdUntil: now + S.HOLD_MAX_MIN * 60000, ...qEv(st, now) });
    else if (st === "left") qSet(b, key, { status: "left", pairId: null, ...qEv(st, now) });
    else qSet(b, key, { status: "available", holdUntil: 0, ...qEv(st, now) });
  } else if (p.status === "rest" && (st === "back" || st === "left")) qSet(b, key, { ...(st === "left" ? { status: "left", pairId: null } : { status: "available", waitSince: now }), ...qEv(st, now) });
  else if (p.status === "left" && st === "back") qSet(b, key, { status: "available", waitSince: now, frozenWaitMs: 0, ...qEv(st, now) });
  else return;
  qLog(b, `${p.name}: ${st}`); send(b, "Player");
}
export function group(keys: string[]) {
  if (!guard() || keys.length < 2) return;
  const P = players(), b = writeBatch(db), id = crypto.randomUUID().slice(0, 8), now = Date.now(), old = new Set(keys.map((k) => P.find((x) => x.key === k)?.pairId).filter(Boolean));
  P.filter((p) => p.pairId && old.has(p.pairId) && !keys.includes(p.key)).forEach((p) => qSet(b, p.key, { pairId: null }));
  keys.forEach((k) => qSet(b, k, { pairId: id, waitSince: now, frozenWaitMs: 0 }));
  qLog(b, `Grouped: ${keys.map((k) => P.find((p) => p.key === k)?.name).join(", ")}`); send(b, "Group");
}
export function ungroup(key: string) {
  if (!guard()) return;
  const P = players(), mine = P.find((p) => p.key === key); if (!mine?.pairId) return;
  const b = writeBatch(db); P.filter((p) => p.pairId === mine.pairId).forEach((p) => qSet(b, p.key, { pairId: null })); qLog(b, `Ungrouped ${mine.name}`); send(b, "Ungroup");
}
/** Add (+1) or close (−1) a court. Busy courts close after their game (V1 qCourts). 2 to 6 courts. */
export function courts(d: 1 | -1) {
  if (!guard()) return;
  const cs = courtsOf(), open = cs.filter((c) => c.open && !c.closing), act = liveMatches(), up: Record<number, CourtState> = {};
  const max = Math.min(6, nCourts());
  if (d > 0) { if (open.length >= max) return toast(`Maximum is ${max} courts.`, "error"); const c = cs.find((x) => !x.open || x.closing); up[c ? c.n : (cs.at(-1)?.n ?? 0) + 1] = { open: true, closing: false }; }
  else { if (open.length <= 2) return toast("Minimum is 2 courts.", "error"); const c = open.at(-1)!; up[c.n] = act.some((m) => m.court === c.n && m.status !== "ready") ? { open: true, closing: true } : { open: false, closing: false }; }
  const full: Record<number, CourtState> = {}; cs.forEach((c) => { full[c.n] = { open: c.open, closing: !!c.closing }; }); Object.assign(full, up);
  const b = writeBatch(db); b.set(ref(T(), "openPlayActive", useOP.getState().active!.id), { courts: full, courtLog: arrayUnion({ at: Date.now(), open: Object.values(full).filter((c) => c.open).length }) }, { merge: true }); send(b, "Courts");
}
export function saveQueueSettings(s: Partial<QSettings>) {
  if (!useOP.getState().active) return;
  const b = writeBatch(db); b.set(ref(T(), "openPlayActive", useOP.getState().active!.id), { settings: s }, { merge: true }); qLog(b, "Queue settings changed"); send(b, "Settings");
}

/** Level and "plays with" from the queue (V1 qLevelModal). */
export function setLevel(cid: string, name: string, old: string | null, level: string, pref: "same" | "near" | "any") {
  const b = writeBatch(db);
  b.update(ref(T(), "customers", cid), { level, pref, levelBy: "staff", levelUpdatedAt: serverTimestamp(), levelUpdatedBy: me(), updatedAt: serverTimestamp() });
  useLive.setState((s) => ({ customers: s.customers.map((c) => (c.id === cid ? { ...c, level, pref } : c)) }));
  if (useOP.getState().active) qLog(b, `${name}: level ${old ?? "none"} → ${level}`);
  send(b, "Level");
}

/** The TV state as of now. Confirmed = paid slots plus manual adds not yet paid (V1 rule). */
export function currentDisplay() {
  const { active: a, paid, manual } = useOP.getState();
  if (!a) return null;
  const S = settingsOf(), keys = new Set(Object.values(paid).filter((p) => p.session === a.session).map((p) => p.key));
  manual.filter((m) => m.session === a.session).forEach((m) => keys.add(opKey(dateKey(), a.session, { name: m.name, handle: null })));
  const st = displayState({ label: a.label, venue: String(useLive.getState().settings.businessName ?? ""), mode: S.GAME_MODE, cap: S.CAP_MIN, confirmed: keys.size, courts: courtsOf(), matches: liveMatches(), players: players(), stopped: !!a.stoppedAt });
  // "Show on TV": the TV shows the top 10 until boardUntil, then goes back to the courts by itself
  const board = a.boardUntil && a.boardUntil > Date.now() && useOP.getState().cfg.recordResults ? leaderboard(a.label, useOP.getState().matches.filter((m) => m.sessionId === a.id), players()) : null;
  return board?.rows.length ? { ...st, board, boardUntil: a.boardUntil! } : st;
}

let lastDisplay = "", lastAt = 0, retry: ReturnType<typeof setTimeout> | undefined;
/** Leader keeps the public TV state current (companies/{t}/public/display). Throttled, only when it changed. */
export function publishDisplay(force = false) {
  const a = useOP.getState().active;
  if (!a || !isLeader()) return;
  const st = currentDisplay(); if (!st) return;
  const j = JSON.stringify(st);
  if (!force && j === lastDisplay) return;
  if (!force && Date.now() - lastAt < 2000) { clearTimeout(retry); retry = setTimeout(() => publishDisplay(), 2100); return; }
  lastDisplay = j; lastAt = Date.now();
  const b = writeBatch(db); b.set(ref(T(), "public", "display"), { ...st, at: Date.now() }); b.commit().catch(() => {});
}
