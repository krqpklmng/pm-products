/** Coach profiles, the public copy for the booking page, and the coach login limit. The fee is on the coaching package, not the coach. */
import type { AvailSeries } from "./coachAvail";
import type { Limits } from "./licensing";

export interface CoachProfile { id: string; name: string; uid: string | null; email: string; active: boolean; bookable: boolean; intro: string; color: string; /** old hourly rates, kept for sessions sold before packages had a coach fee */ clientRate?: number; payRate?: number }
export interface CoachPublic { name: string; intro: string; bookable: boolean; color: string; series: Omit<AvailSeries, "coachId">[] }
export type CoachStatus = "pending" | "accepted" | "declined";

/** What book.html may read: no rates, email or login. */
export function toCoachPublic(p: CoachProfile, series: AvailSeries[]): CoachPublic {
  return { name: p.name, intro: p.intro, bookable: p.bookable && p.active, color: p.color, series: series.map(({ coachId: _c, ...s }) => s) };
}


export const DEFAULT_COACH_LIMIT = 3;
export const coachLimit = (l: Partial<Limits> | null | undefined) => l?.coaches ?? DEFAULT_COACH_LIMIT;
export const coachLimitUsed = (L: { active: boolean }[]) => L.filter((c) => c.active).length;

export const COACH_COLORS = ["#15803d", "#0f766e", "#7c3aed", "#0a63f6", "#b45309", "#be185d"];
