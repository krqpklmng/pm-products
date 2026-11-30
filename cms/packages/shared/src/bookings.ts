/** Court bookings: one Firestore doc per court-hour, id `{date}_{HH}_c{court}` (same as V1). */
/** Why courts are closed, for Analytics. Older blocks have none: `guessReason` reads it from the label. */
export type BlockReason = "rain" | "repair" | "event" | "private" | "other";
export const BLOCK_REASONS: [BlockReason, string][] = [["rain", "Rain"], ["repair", "Repairs"], ["event", "Event"], ["private", "Private use"], ["other", "Other"]];
export interface Block { id?: string; label?: string; days?: number[]; from: number; to: number; courts?: number[]; reason?: BlockReason }
export interface OnceBlock { date: string; from: number; to: number; label?: string; courts?: number[]; group?: string; reason?: BlockReason }
export interface Schedule { open: number; close: number; blocks: Block[]; once: OnceBlock[]; skips: { date: string; blockId?: string | null }[] }
export const SCHEDULE0: Schedule = { open: 7, close: 22, blocks: [], once: [], skips: [] };

export const pad2 = (h: number) => String(h).padStart(2, "0");
export const slotId = (date: string, hour: number, court: number) => `${date}_${pad2(hour)}_c${court}`;
export const coachKey = (date: string, hour: number, coach: string) => `${date}_${pad2(hour)}_k${coach}`;
export const slotIds = (date: string, hour: number, court: number, hours: number) => Array.from({ length: hours }, (_, i) => slotId(date, hour + i, court));
export const hourLabel = (h: number) => `${((h + 11) % 12) + 1} ${h % 24 < 12 ? "AM" : "PM"}`;
export const hoursOf = (s: Schedule) => Array.from({ length: Math.max(0, s.close - s.open) }, (_, i) => i + s.open);
const dow = (d: string) => new Date(`${d}T00:00`).getDay();
const onCourt = (b: { courts?: number[] }, c?: number) => c == null || !(b.courts ?? []).length || b.courts!.includes(c);

/** The block covering this hour (court omitted = on any court): a one-time block first, then a weekly one. */
function blockOf(s: Schedule, d: string, h: number, c?: number): Block | OnceBlock | undefined {
  return s.once.find((b) => b.date === d && h >= b.from && h < b.to && onCourt(b, c))
    ?? s.blocks.find((b) => (b.days ?? []).includes(dow(d)) && h >= b.from && h < b.to && onCourt(b, c) && !s.skips.some((x) => x.date === d && (!x.blockId || x.blockId === b.id)));
}
/** Name of the block covering this hour (court omitted = on any court), or null. */
export function blockAt(s: Schedule, d: string, h: number, c?: number): string | null {
  const b = blockOf(s, d, h, c);
  return b ? b.label || "Blocked" : null;
}
export function guessReason(label: string): BlockReason {
  return /rain|bagyo|typhoon|flood/i.test(label) ? "rain" : /repair|maint|fix|resurfac/i.test(label) ? "repair" : /tourn|event|clinic|league/i.test(label) ? "event" : /private|exclusive/i.test(label) ? "private" : "other";
}
/** Why this hour is closed, or null when it isn't. */
export function closureAt(s: Schedule, d: string, h: number, c?: number): BlockReason | null {
  const b = blockOf(s, d, h, c);
  return b ? b.reason ?? guessReason(b.label ?? "") : null;
}
export function blockedFor(s: Schedule, d: string, h: number, n: number, c?: number) {
  for (let i = 0; i < n; i++) { const b = blockAt(s, d, h + i, c); if (b) return b; }
  return null;
}
/** Blocked on every court for that span. */
export function blockedAll(s: Schedule, d: string, h: number, n: number, courts: number) {
  return Array.from({ length: courts }, (_, i) => i + 1).every((c) => blockedFor(s, d, h, n, c)) ? blockedFor(s, d, h, n, 1) : null;
}

export function isFree(i: { sch: Schedule; taken: Set<string>; coachTaken?: Set<string>; override: boolean; date: string; hour: number; court: number; hours: number; coachId?: string | null }) {
  if (i.hour < i.sch.open || i.hour + i.hours - 1 > i.sch.close - 1) return false;
  if (!i.override && blockedFor(i.sch, i.date, i.hour, i.hours, i.court)) return false;
  for (let k = 0; k < i.hours; k++) {
    if (i.taken.has(slotId(i.date, i.hour + k, i.court))) return false;
    if (i.coachId && i.coachTaken?.has(coachKey(i.date, i.hour + k, i.coachId))) return false;
  }
  return true;
}

/** A one-time block as edited: one or more days in a row. */
export interface OnceRange extends OnceBlock { until: string }
export const MAX_BLOCK_DAYS = 60;
export const isWholeDay = (b: { from: number; to: number }) => b.from === 0 && b.to === 24;
const dayNo = (d: string) => Math.round(Date.parse(`${d}T00:00Z`) / 86_400_000);
export const daysIn = (from: string, until: string) => (from && until ? dayNo(until) - dayNo(from) + 1 : 0);
/** Stored as one entry per date, which V1 and the booking page already read. Days of one event share a group. */
export function expandOnce(L: OnceRange[], newId: () => string): OnceBlock[] {
  return L.flatMap(({ until, group, ...b }) => {
    const n = Math.max(1, daysIn(b.date, until)), id = n > 1 ? group ?? newId() : null;
    return Array.from({ length: n }, (_, i): OnceBlock => ({ ...b, date: new Date((dayNo(b.date) + i) * 86_400_000).toISOString().slice(0, 10), ...(id ? { group: id } : {}) }));
  });
}
/** Joins consecutive days of the same event back into one range. Days that differ stay separate. */
export function groupOnce(L: OnceBlock[]): OnceRange[] {
  const out: OnceRange[] = [], same = (a: OnceBlock, b: OnceBlock) => a.from === b.from && a.to === b.to && (a.label ?? "") === (b.label ?? "") && (a.reason ?? "") === (b.reason ?? "") && (a.courts ?? []).join() === (b.courts ?? []).join();
  for (const b of [...L].sort((x, y) => x.date.localeCompare(y.date))) {
    const r = b.group ? out.find((x) => x.group === b.group && same(x, b) && dayNo(x.until) + 1 === dayNo(b.date)) : undefined;
    if (r) r.until = b.date; else out.push({ ...b, until: b.date });
  }
  return out;
}
/** Upcoming dates a weekly block falls on, for picking a date to skip. */
export function nextDates(days: number[], from: string, n: number): string[] {
  const out: string[] = [];
  for (let i = 0; days.length && out.length < n; i++) { const d = new Date((dayNo(from) + i) * 86_400_000); if (days.includes(d.getUTCDay())) out.push(d.toISOString().slice(0, 10)); }
  return out;
}
export const isCourtRentalName = (n?: string) => /court\s*rental/i.test(n ?? "");
/** Court-hours an item books: Court Rental = 1; a package = qty of its Court Rental parts. */
export function bookHrs(p: { name: string; type?: string; components?: { name: string; qty?: number }[] }) {
  if (isCourtRentalName(p.name)) return 1;
  if (p.type === "package") return (p.components ?? []).filter((c) => isCourtRentalName(c.name)).reduce((s, c) => s + (Number(c.qty) || 1), 0);
  return 0;
}
/** Courts the venue can book: its setting (default 4), never more than the license allows. */
export const courtCount = (settings: { courtCount?: unknown }, licensed?: number) => Math.max(1, Math.min(Number(settings.courtCount) || 4, licensed || 99));

/** Selected `court:hour` cells → consecutive runs per court. */
export function runsOf(cells: Set<string>) {
  const by: Record<number, number[]> = {};
  cells.forEach((k) => { const [c, h] = k.split(":").map(Number) as [number, number]; (by[c] ??= []).push(h); });
  const out: { court: number; hour: number; hours: number }[] = [];
  Object.keys(by).map(Number).sort((a, b) => a - b).forEach((c) => {
    const hs = by[c]!.sort((a, b) => a - b);
    hs.forEach((h, i) => { const last = out.at(-1); if (i && last && last.court === c && last.hour + last.hours === h) last.hours++; else out.push({ court: c, hour: h, hours: 1 }); });
  });
  return out;
}
/** Court-hours one online request may hold. Each slot costs two lookups in the security rules, which allow 20 per save. */
export const MAX_ONLINE_HOURS = 8;
export const runText = (r: { court: number; hour: number; hours: number }) => `Court ${r.court}, ${hourLabel(r.hour)}–${hourLabel(r.hour + r.hours)}`;
/** Court-hour docs grouped into bookings (by `group`), each sorted by hour. */
export function bookingGroups<T extends { id: string; group?: string | null; hour: number }>(slots: T[]): T[][] {
  const G: Record<string, T[]> = {};
  slots.forEach((s) => (G[s.group ?? s.id] ??= []).push(s));
  return Object.values(G).map((L) => L.sort((a, b) => a.hour - b.hour)).sort((a, b) => a[0]!.hour - b[0]!.hour);
}
