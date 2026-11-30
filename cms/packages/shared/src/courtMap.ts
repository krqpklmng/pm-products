import { blockedFor, isFree, type Schedule } from "./bookings";

/** Floor plan of the booking page's court map: 44 x 20 ft courts at 5px per foot, drawn isometrically by the page. */
export const COURT_W = 220, COURT_D = 100, COURT_GAP = 26;
/** Floor point (x right, y toward the viewer, z up) to drawing point. */
export const iso = (x: number, y: number, z = 0): [number, number] => [(x - y) * 0.866, (x + y) * 0.5 - z];

export function courtMap(n: number) {
  const W = COURT_W, D = COURT_D, G = COURT_GAP, cols = n < 3 ? 1 : 2, rows = Math.ceil(n / cols);
  const X = cols * W + (cols + 1) * G, Y = rows * D + (rows + 1) * G;
  const courts = Array.from({ length: n }, (_, i) => ({ court: i + 1, x: G + (i % cols) * (W + G), y: G + Math.floor(i / cols) * (D + G) }));
  return { W, D, X, Y, courts, viewBox: `${(-Y * 0.866 - 6).toFixed(1)} -26 ${((X + Y) * 0.866 + 12).toFixed(1)} ${(X + Y) * 0.5 + 44}` };
}

export type CourtState = "free" | "yours" | "taken" | "event";
export interface CourtView { court: number; state: CourtState; label: string }
/** What each court shows. `cells` ("court:hour") means Multiple mode; otherwise `pick` is the chosen time. */
export function courtStates(i: { sch: Schedule; taken: Set<string>; date: string; courts: number; hours: number[]; pick: { hour: number; court: number; hours: number } | null; cells?: Set<string> }): CourtView[] {
  return Array.from({ length: i.courts }, (_, k) => {
    const court = k + 1;
    const open = (hour: number, hours: number) => isFree({ sch: i.sch, taken: i.taken, override: false, date: i.date, hour, court, hours });
    if (i.pick && !i.cells) {
      if (open(i.pick.hour, i.pick.hours)) return i.pick.court === court ? { court, state: "yours", label: "Yours" } : { court, state: "free", label: "Free" };
      return blockedFor(i.sch, i.date, i.pick.hour, i.pick.hours, court) ? { court, state: "event", label: "Event" } : { court, state: "taken", label: "Taken" };
    }
    const free = i.hours.filter((h) => open(h, 1)), mine = free.filter((h) => i.cells?.has(`${court}:${h}`)).length;
    if (mine) return { court, state: "yours", label: `${mine} hr${mine > 1 ? "s" : ""}` };
    return free.length ? { court, state: "free", label: `${free.length} free` } : { court, state: "taken", label: "Taken" };
  });
}
