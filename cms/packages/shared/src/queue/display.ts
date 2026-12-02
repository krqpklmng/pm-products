/** What the TV display shows. Written to companies/{t}/public/display by the queue device; read without signing in. */
import { isDone, waitMin, type QMatch, type QPlayer } from "./engine";

/** n: short name, l: level, a: Reclub photo, g: group color number (players who play together). This document is public, so nothing else about a player goes in it. */
export interface DisplayPlayer { n: string; l: string | null; a: string | null; g?: number | null }
export interface DisplayCourt { n: number; closing: boolean; status: "free" | "called" | "playing"; t1: DisplayPlayer[]; t2: DisplayPlayer[]; noTeams: boolean; startedAt: number | null; calledAt: number | null; mode: string | null; limit: number | null }
/** waitFrom: the four players' average wait, as a start time, so the TV can count up on its own. */
export interface DisplayNext { t1: DisplayPlayer[]; t2: DisplayPlayer[]; noTeams: boolean; waitFrom: number }
export interface DisplayCounts { confirmed: number; checkedIn: number; playing: number; waiting: number; resting: number; left: number }
export interface DisplayState { v: 2; active: boolean; label: string; venue: string; mode: string; cap: number; courts: DisplayCourt[]; next: DisplayNext[]; readyCount: number; stopped?: boolean; counts: DisplayCounts; levels: Record<string, number> }

/** TV look, saved in companies/{t}/public/tv. */
export interface TvSettings { theme: "light" | "dark"; layout: "auto" | "rows" | "cols"; showNext: boolean; showWait: boolean; logo: string | null }
export const DEFAULT_TV: TvSettings = { theme: "light", layout: "auto", showNext: true, showWait: true, logo: null };

/** Stripe colors that tell groups apart. All readable as text on white. */
export const GROUP_COLORS = ["#7c3aed", "#0e7490", "#be185d", "#b45309", "#1d4ed8", "#4d7c0f"];
/** Color number for each group id. Groups share a color only when there are more groups than colors. */
export function groupColors(players: { pairId: string | null }[]): Record<string, number> {
  const N = GROUP_COLORS.length, out: Record<string, number> = {}, used = new Set<number>();
  [...new Set(players.flatMap((p) => (p.pairId ? [p.pairId] : [])))].sort().forEach((id) => {
    let c = [...id].reduce((s, x) => s + x.charCodeAt(0), 0) % N;
    if (used.size < N) while (used.has(c)) c = (c + 1) % N;
    used.add(c); out[id] = c;
  });
  return out;
}

/** TV name: the full name, cut with "…" only past 20 characters. */
export const tvName = (n: string) => { const s = n.trim().replace(/\s+/g, " "); return s.length > 20 ? `${s.slice(0, 19).trimEnd()}…` : s; };

/** End-of-session leaderboard: wins over games with a recorded result. Ranked by wins, then fewer games; full ties share a rank. */
export interface BoardRow { n: string; a: string | null; w: number; g: number; r: number }
export interface Board { label: string; games: number; rows: BoardRow[] }
export function leaderboard(label: string, matches: QMatch[], players: { key: string; name: string; avatar?: string | null }[], top = 10): Board {
  const done = matches.filter((m) => m.status === "done" && m.won?.length), pm = Object.fromEntries(players.map((p) => [p.key, p])), t: Record<string, { w: number; g: number }> = {};
  done.forEach((m) => [...m.team1, ...m.team2].forEach((k) => { const x = (t[k] ??= { w: 0, g: 0 }); x.g++; if (m.won!.includes(k)) x.w++; }));
  const rows = Object.entries(t).filter(([k]) => pm[k]).map(([k, x]) => ({ n: tvName(pm[k]!.name), a: pm[k]!.avatar?.startsWith("https://") ? pm[k]!.avatar! : null, ...x, r: 0 }))
    .sort((a, b) => b.w - a.w || a.g - b.g || a.n.localeCompare(b.n));
  rows.forEach((x, i) => { const p = rows[i - 1]; x.r = p && p.w === x.w && p.g === x.g ? p.r : i + 1; });
  return { label, games: done.length, rows: rows.slice(0, top) };
}

/** Grid columns for n courts. "auto" picks the count that gives the biggest cards in a w × h area. */
export function tvCols(n: number, layout: TvSettings["layout"], w: number, h: number): number {
  if (layout !== "auto") return n <= 1 ? 1 : n <= 4 ? 2 : 3;
  let best = 1, size = -1;
  for (let c = 1; c <= n; c++) { const s = Math.min(w / c / 1.35, h / Math.ceil(n / c)); if (s > size + 1) { size = s; best = c; } }
  return best;
}

export function displayState(i: { label: string; venue: string; mode: string; cap: number; confirmed: number; courts: { n: number; open: boolean; closing?: boolean }[]; matches: QMatch[]; players: QPlayer[]; now?: number; stopped?: boolean }): DisplayState {
  const now = i.now ?? Date.now(), pm = Object.fromEntries(i.players.map((p) => [p.key, p])), gc = groupColors(i.players);
  const N = (ks: string[]): DisplayPlayer[] => ks.map((k) => {
    const p = pm[k];
    return p ? { n: tvName(p.name), l: p.level ?? null, a: p.avatar?.startsWith("https://") ? p.avatar : null, g: p.pairId ? gc[p.pairId]! : null } : { n: "?", l: null, a: null, g: null };
  });
  const courts = i.courts.filter((c) => c.open);
  const ready = i.matches.filter((m) => m.status === "ready").sort((a, b) => a.formedAt - b.formedAt);
  const onCourt = new Set(i.matches.filter((m) => m.status !== "ready" && courts.some((c) => c.n === m.court)).flatMap((m) => [...m.team1, ...m.team2]));
  const off = i.players.filter((p) => !onCourt.has(p.key)), levels: Record<string, number> = {};
  i.players.forEach((p) => { if (p.status !== "left") { const l = p.level ?? "none"; levels[l] = (levels[l] ?? 0) + 1; } });
  return {
    v: 2, active: true, label: i.label, venue: i.venue, mode: i.mode, cap: i.cap, levels,
    courts: courts.map((c) => {
      const m = i.matches.find((x) => x.court === c.n && x.status !== "ready");
      return { n: c.n, closing: !!c.closing, status: m ? (m.status === "playing" ? "playing" : "called") : "free", t1: m ? N(m.team1) : [], t2: m ? N(m.team2) : [], noTeams: !!m?.noTeams,
        startedAt: m?.startedAt ?? null, calledAt: m?.calledAt ?? null, mode: m?.mode ?? null, limit: m?.limit ?? null };
    }),
    next: ready.slice(0, 3).map((m) => {
      const ps = [...m.team1, ...m.team2].map((k) => pm[k]).filter((p): p is QPlayer => !!p);
      // whole minutes, so an unchanged queue doesn't rewrite the document
      const avg = ps.length ? ps.reduce((s, p) => s + waitMin(p, now), 0) / ps.length : 0;
      return { t1: N(m.team1), t2: N(m.team2), noTeams: !!m.noTeams, waitFrom: Math.round((now - avg * 60000) / 60000) * 60000 };
    }),
    readyCount: ready.length, ...(i.stopped ? { stopped: true } : {}),
    counts: { confirmed: i.confirmed, checkedIn: i.players.length, playing: onCourt.size, waiting: off.filter((p) => p.status === "available" && !(i.stopped && isDone(p, i.matches))).length,
      resting: off.filter((p) => p.status === "rest" || p.status === "hold").length, left: off.filter((p) => p.status === "left").length },
  };
}
