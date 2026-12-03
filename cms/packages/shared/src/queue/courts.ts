import type { QMatch, QPlayer } from "./engine";

type Live = Pick<QMatch, "id" | "court" | "status">;
const on = (ms: Live[], n: number) => ms.find((m) => m.court === n && (m.status === "called" || m.status === "playing"));

/** Moving the game on court `from` to court `to`. A game already on `to` swaps to `from`. */
export function courtMove(matches: Live[], from: number, to: number): { id: string; court: number }[] {
  const a = on(matches, from), b = on(matches, to);
  if (!a || from === to) return [];
  return b ? [{ id: a.id, court: to }, { id: b.id, court: from }] : [{ id: a.id, court: to }];
}

/** Game clock counts up. Timed games turn "soon" in the last 3 minutes and "late" at the limit. */
export function gameClock(startedAt: number, limit: number | null | undefined, now: number) {
  const ms = Math.max(0, now - startedAt), cap = limit ? limit * 60000 : 0;
  const tone = !cap ? "" : ms >= cap ? "late" : ms >= cap - 180000 ? "soon" : "";
  return { ms, tone: tone as "" | "soon" | "late", over: cap && ms > cap ? ms - cap : 0 };
}

export type RecallMode = "next" | "called" | "all";
/** Stopped matchmaking, undo what's lined up: cancel ready (and called) matches; "all" also brings Rest/Hold players back. Games playing stay. */
export function recallPlan(matches: Pick<QMatch, "id" | "status" | "team1" | "team2">[], players: Pick<QPlayer, "key" | "status">[], mode: RecallMode) {
  const cancel = matches.filter((m) => m.status === "ready" || (mode !== "next" && m.status === "called"));
  const back = mode === "all" ? players.filter((p) => p.status === "rest" || p.status === "hold").map((p) => p.key) : [];
  const n = new Set([...cancel.flatMap((m) => [...m.team1, ...m.team2]), ...back]).size;
  return { cancel: cancel.map((m) => m.id), back, players: n };
}

/** Tier for a hand-picked match: 2 ("Wider levels") when levels are more than one apart. Players with no level are ignored. */
export const manualTier = (ps: Pick<QPlayer, "lv">[]) => { const l = ps.map((p) => p.lv).filter(Boolean); return l.length && Math.max(...l) - Math.min(...l) > 1 ? 2 : 1; };
