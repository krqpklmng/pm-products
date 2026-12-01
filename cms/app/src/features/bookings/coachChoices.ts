import { coachKey, isCoachOpen, nextOpen, type AvailSeries, type CoachProfile } from "@pm/shared";

export type CoachChoice = { coach: Pick<CoachProfile, "id" | "name" | "clientRate" | "payRate" | "intro" | "color" | "active" | "bookable">; state: "free" | "busy" | "off"; next: { date: string; hour: number } | null; pickable: boolean };
const ORDER = { free: 0, busy: 1, off: 2 } as const;

/** Coaches for one booking time: free (in their hours, not booked), busy (booked then: never), off (outside their hours: managers only). */
export function coachChoices(i: { coaches: CoachChoice["coach"][]; series: AvailSeries[]; takenCoach: Set<string>; date: string; hour: number; hours: number; manager: boolean }): CoachChoice[] {
  return i.coaches.filter((c) => c.active && c.bookable).map((c): CoachChoice => {
    const S = i.series.filter((s) => s.coachId === c.id);
    const busy = Array.from({ length: i.hours }, (_, k) => coachKey(i.date, i.hour + k, c.id)).some((k) => i.takenCoach.has(k));
    const state = busy ? "busy" : isCoachOpen(S, i.date, i.hour, i.hours) ? "free" : "off";
    return { coach: c, state, next: state === "free" ? null : nextOpen(S, i.takenCoach, c.id, { date: i.date, hour: i.hour + 1 }, i.hours, 30), pickable: state === "free" || (state === "off" && i.manager) };
  }).sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.coach.name.localeCompare(b.coach.name));
}
