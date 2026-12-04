/** Coach money and the coach's outlook (Home): fees from the coach-safe copies, the venue charge, and booked-but-not-ordered sessions. */
import { peso } from "./money";
import { addDays } from "./coachAvail";

type Copy = { id: string; coachId: string; date: string; hour: number; hours: number; coachStatus: string; fee?: number | null; payRate?: number };

/** What the coach earns for one booking copy: the package fee stored on it, else the old pay rate × hours. */
export const copyFee = (b: { fee?: number | null; payRate?: number; hours: number }, legacyPayRate = 0) => b.fee ?? (b.payRate || legacyPayRate) * b.hours;

/** The automatic payout deduction for the venue's charge to the coach. */
export function venueChargeLine(hours: number, rate: number): { label: string; amount: number; kind: "venue" } | null {
  if (!hours || !rate) return null;
  return { label: `Venue charge, ${hours} hr${hours === 1 ? "" : "s"} × ${peso(rate)}`, amount: -hours * rate, kind: "venue" };
}

/** Accepted bookings with no order session yet (same booking group, or same coach, date and hour). */
export function bookedOnly<T extends Copy>(copies: T[], sessions: { group?: string | null; coachId: string; date: string; hour: number | null }[]): T[] {
  return copies.filter((c) => c.coachStatus === "accepted" && !sessions.some((s) => (s.group && s.group === c.id) || (s.coachId === c.coachId && s.date === c.date && s.hour === c.hour)));
}

/** One day for the coach: sessions (accepted), the one going on at nowHour, the next one, and open hours still ahead (nowHour -1: whole day). */
export function dayOutlook<T extends Copy>(copies: T[], ranges: { from: number; to: number }[], date: string, nowHour: number) {
  const sessions = copies.filter((c) => c.date === date && c.coachStatus === "accepted").sort((a, b) => a.hour - b.hour);
  const now = sessions.find((s) => s.hour <= nowHour && nowHour < s.hour + s.hours) ?? null;
  const next = sessions.find((s) => s.hour > nowHour) ?? null;
  const booked = new Set(sessions.flatMap((s) => Array.from({ length: s.hours }, (_, k) => s.hour + k)));
  const open: { from: number; to: number }[] = [];
  for (const r of ranges) for (let h = Math.max(r.from, nowHour + 1); h < r.to; h++) {
    if (booked.has(h)) continue;
    const last = open.at(-1);
    if (last && last.to === h) last.to = h + 1; else open.push({ from: h, to: h + 1 });
  }
  return { sessions, now, next, open };
}

/** Sessions not yet over (accepted or waiting, not declined), soonest first. A session still running today counts. */
export function upcomingSessions<T extends Copy>(copies: T[], today: string, nowHour: number): T[] {
  return copies.filter((c) => c.coachStatus !== "declined" && (c.date > today || (c.date === today && c.hour + c.hours > nowHour)))
    .sort((a, b) => a.date.localeCompare(b.date) || a.hour - b.hour);
}

/** The week (Mon–Sun) for the coach: accepted sessions, hours, fees, the venue charge and what they receive. */
export function weekOutlook(copies: Copy[], weekStart: string, rate: number, legacyPayRate = 0) {
  const end = addDays(weekStart, 6), L = copies.filter((c) => c.coachStatus === "accepted" && c.date >= weekStart && c.date <= end);
  const hours = L.reduce((n, c) => n + c.hours, 0), fees = L.reduce((n, c) => n + copyFee(c, legacyPayRate), 0), charge = hours * rate;
  return { sessions: L.length, hours, fees, charge, net: fees - charge };
}
