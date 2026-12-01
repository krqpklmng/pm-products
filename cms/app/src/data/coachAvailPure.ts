import { isCoachOpen, toCoachPublic, type AvailSeries, type CoachProfile } from "@pm/shared";

/** Booked sessions that now fall outside the coach's hours (day off, hours shrunk). Start of each is returned. */
export function bookedConflicts(series: AvailSeries[], sessions: { date: string; hour: number; hours: number }[]): { date: string; hour: number }[] {
  return sessions.filter((s) => !isCoachOpen(series, s.date, s.hour, s.hours)).map((s) => ({ date: s.date, hour: s.hour }));
}

/** What to write to coachPublic/{id}: staff (admin roles) write the whole public profile; a coach only their schedules (merge). */
export function publicWrite(p: CoachProfile, series: AvailSeries[], staff: boolean): { data: Record<string, unknown>; merge: boolean } {
  const pub = toCoachPublic(p, series);
  return staff ? { data: { ...pub }, merge: false } : { data: { series: pub.series }, merge: true };
}
