/** What to change next time, from fixed rules over an Open Play report. Worst first. */
import type { Bucket, OpReport, OpTrends } from "./openplayReport";

export type SuggestKind = "courts" | "levels" | "fair" | "flow" | "people";
export interface Suggestion { id: string; kind: SuggestKind; score: number; title: string; detail: string }

const MIN = 60000;
const m = (ms: number) => `${Math.round(ms / MIN)} min`;
const clock = (t: number) => new Date(t).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });
const pct = (x: number) => `${Math.round(x * 100)}%`;
const some = (a: string[], n = 3) => (a.length <= n ? a.join(", ") : `${a.slice(0, n).join(", ")} and ${a.length - n} more`);
const n = (c: number, w: string) => `${c} ${w}${c === 1 ? "" : "s"}`;

/** Longest stretch of consecutive 15-minute blocks that match. */
function stretch(B: Bucket[], ok: (b: Bucket) => boolean, min: number): Bucket[] | null {
  let best: Bucket[] = [], cur: Bucket[] = [];
  for (const b of B) { cur = ok(b) ? [...cur, b] : []; if (cur.length > best.length) best = cur; }
  return best.length >= min ? best : null;
}
const span = (L: Bucket[]) => `${clock(L[0]!.at)} to ${clock(L.at(-1)!.at + 15 * MIN)}`;

/** Null when there is too little to go on. */
export function suggest(r: OpReport): Suggestion[] | null {
  if (r.checkedIn < 8 || r.games.length < 8) return null;
  const out: Suggestion[] = [], add = (id: string, kind: SuggestKind, score: number, title: string, detail: string) => out.push({ id, kind, score, title, detail });
  const stop = r.stoppedAt ?? r.end, B = r.buckets.filter((b) => b.at >= r.start - 15 * MIN && b.at + 15 * MIN <= stop + MIN && b.courts > 0), target = r.target * MIN;

  const busy = stretch(B, (b) => b.waitMs != null && b.waitMs > target && b.use >= 0.8, 2);
  if (busy) {
    const w = Math.max(...busy.map((b) => b.waitMs!)), c = Math.max(...busy.map((b) => b.courts)), shorter = r.timed && r.capMin > 10;
    add("busy", "courts", 90 + w / MIN, `Waits passed ${r.target} min from ${span(busy)}`, `Up to ${Math.max(...busy.map((b) => b.players))} players on ${n(c, "court")}, with a typical wait of ${m(w)}. Open another court then${shorter ? `, or set games to ${r.capMin - 3} min` : ""}.`);
  }
  const idle = stretch(B, (b) => b.use < 0.5 && b.courts > 2, 3);
  if (idle) add("idle", "courts", 45 + idle.length, `Courts were mostly empty from ${span(idle)}`, `They were used ${pct(idle.reduce((s, b) => s + b.use, 0) / idle.length)} of the time. Closing one court then would be enough.`);
  if (r.medianGameMs) {
    const cycle = r.medianGameMs + (r.turnoverMs ?? 0), cap = (c: number) => Math.floor(4 * c * (1 + target / cycle)), full = stretch(B, (b) => b.players > cap(b.courts), 2);
    if (full) { const c = Math.max(...full.map((b) => b.courts)); add("limit", "courts", 70, `${n(c, "court")} fit about ${cap(c)} players`, `${Math.max(...full.map((b) => b.players))} were here from ${span(full)}. Past about ${cap(c)}, waits go over ${r.target} min. Consider it as the player limit.`); }
  }
  if (r.noLevel.length) add("nolevel", "levels", 85 + r.noLevel.length, `${n(r.noLevel.length, "player")} had no level`, `${some(r.noLevel)} couldn't be matched without one. Add levels at check-in.`);
  const graded = r.grades.even + r.grades.close + r.grades.far;
  if (graded >= 10 && r.farShare! >= 0.2) add("far", "levels", 60 + r.farShare! * 50, `${pct(r.farShare!)} of games had levels far apart`, `${n(r.grades.far, "game")} of ${graded}${r.farPlayers.length ? `, most often with ${some(r.farPlayers.map((x) => x.name))}. Check their levels` : ". Check player levels"}, or split the session by level.`);
  if (r.avgWaitMs) {
    const slow = r.levels.filter((l) => l.players >= 3 && l.avgWaitMs != null && l.avgWaitMs >= 1.5 * r.avgWaitMs!).sort((a, b) => b.avgWaitMs! - a.avgWaitMs!)[0];
    if (slow) add("lvwait", "levels", 65, `${slow.level} players waited longest`, `${m(slow.avgWaitMs!)} on average against ${m(r.avgWaitMs)} for everyone. Invite more of that level, or ask them to allow Within 1 level.`);
    const same = r.players.filter((p) => p.pref === "same" && p.avgWaitMs != null && p.avgWaitMs >= 1.5 * r.avgWaitMs!);
    if (same.length) add("same", "fair", 55 + same.length, `Same level only made waits longer`, `${some(same.map((p) => p.name))} waited 1.5 times the average or more. Ask if they accept Within 1 level.`);
  }
  const few = r.players.filter((p) => p.eligible && p.expected != null && p.expected - p.games >= 2).sort((a, b) => b.expected! - b.games - (a.expected! - a.games));
  if (few.length >= 2) { const why = [...new Set(few.map((p) => p.reason).filter((x): x is string => !!x))]; add("few", "fair", 80 + few.length, `${n(few.length, "player")} got 2 or more games fewer than expected`, `${some(few.map((p) => `${p.name} (${p.games} of ${p.expected!.toFixed(1)})`))}. ${why.length ? `Likely why: ${why.join(", ").toLowerCase()}.` : "Give them priority next time."}`); }
  if (r.turnoverN >= 8 && r.turnoverMs! > 4 * MIN) add("turn", "flow", 50 + r.turnoverMs! / MIN, `Courts sat free ${m(r.turnoverMs!)} between games`, `That was the typical gap while players were waiting. ${r.autoCall ? "Start games sooner after the call." : "Turn on automatic calls, or call the next match before the game ends."}`);
  // many games among few players repeat anyway, so compare with what random matches would give
  const N = r.players.filter((p) => p.games).length, possible = (N * (N - 1)) / 2, pairings = r.games.length * 6, chance = possible ? 1 - (possible * (1 - Math.exp(-pairings / possible))) / pairings : 0;
  if (N >= 12 && r.repeatRate != null && r.repeatRate > chance + 0.2) add("repeat", "fair", 40 + r.repeatRate * 20, `${pct(r.repeatRate)} of pairings were repeats`, `About ${pct(chance)} is normal for ${N} players and ${n(r.games.length, "game")}. Players kept meeting the same people. Check for small level groups and groups made by staff.`);
  return out.sort((a, b) => b.score - a.score).slice(0, 5);
}

/** For a date range: what keeps coming back, and who to message. */
export function suggestTrends(t: OpTrends, to: number): Suggestion[] {
  const by = new Map<string, { s: Suggestion; at: OpReport[] }>();
  t.sessions.forEach((r) => suggest(r)?.forEach((s) => { const x = by.get(s.id); by.set(s.id, { s: x && x.s.score > s.score ? x.s : s, at: [...(x?.at ?? []), r] }); }));
  const day = (d: number) => new Date(d).toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" });
  const out = [...by.values()].filter((x) => x.at.length >= 2).map(({ s, at }): Suggestion => ({ ...s, score: s.score + 10 * at.length, title: TREND[s.id] ?? s.title, detail: `In ${at.length} of ${t.sessions.length} sessions: ${some(at.map((r) => day(r.start)), 4)}. Worst: ${s.title}. ${s.detail}` }));
  const gone = t.leftAfterWait.filter((x) => !x.returned && x.at < to - 14 * 864e5);
  if (gone.length) out.push({ id: "risk", kind: "people", score: 120, title: `${n(new Set(gone.map((x) => x.id)).size, "player")} left after a long wait and haven't returned`, detail: `${some([...new Set(gone.map((x) => x.name))])}. Message them before they stop coming.` });
  if (t.slipping?.length) out.push({ id: "slip", kind: "people", score: 110, title: `${n(t.slipping.length, "regular")} stopped coming`, detail: `${some(t.slipping.map((x) => x.name))}: 3 or more sessions earlier, none in the last 14 days.` });
  return out.sort((a, b) => b.score - a.score).slice(0, 5);
}
const TREND: Record<string, string> = {
  busy: "Waits often pass the target", idle: "Courts are often mostly empty", limit: "Sessions often have more players than the courts fit", nolevel: "Players often have no level", far: "Games often have levels far apart",
  lvwait: "One level often waits longest", same: "Same level only often makes waits longer", few: "Some players often get fewer games", turn: "Courts often sit free between games", repeat: "Players often meet the same people",
};
