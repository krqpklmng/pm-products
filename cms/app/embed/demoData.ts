import { slotIds, type DisplayState } from "@pm/shared";
import type { Pub } from "./sdk";

/** Sample data of the /sdk/demo build, for designing custom pages without a real venue. */
export const demoPub: Pub = { venueName: "Sample Pickleball", courtCount: 3, gcashName: "Sample Venue", gcashNumber: "0917 000 0000", bookingNote: "Bring your own paddle." };
export const demoBusy = (d: string) => new Set([...slotIds(d, 9, 1, 2), ...slotIds(d, 13, 3, 1)]);
export function demoDisplay(): DisplayState {
  const p = (n: string, l: string) => ({ n, l, a: null }), now = Date.now();
  return {
    v: 2, active: true, label: "Open Play", venue: "Sample Pickleball", mode: "queue", cap: 24,
    courts: [
      { n: 1, closing: false, status: "playing", t1: [p("Ana C.", "Novice"), p("Ben D.", "Novice")], t2: [p("Cora E.", "Beginner"), p("Dan F.", "Novice")], noTeams: false, startedAt: now - 400000, calledAt: null, mode: "timed", limit: 15 },
      { n: 2, closing: false, status: "called", t1: [p("Ely G.", "Advanced"), p("Fe H.", "Advanced")], t2: [p("Gab I.", "Advanced"), p("Hana J.", "Advanced")], noTeams: false, startedAt: null, calledAt: now - 30000, mode: null, limit: null },
      { n: 3, closing: false, status: "free", t1: [], t2: [], noTeams: false, startedAt: null, calledAt: null, mode: null, limit: null },
    ],
    next: [{ t1: [p("Ian K.", "Novice"), p("Joy L.", "Novice")], t2: [p("Kim M.", "Beginner"), p("Leo N.", "Beginner")], noTeams: false, waitFrom: now - 540000 }],
    readyCount: 1, counts: { confirmed: 16, checkedIn: 14, playing: 4, waiting: 8, resting: 2, left: 0 }, levels: { Novice: 5, Beginner: 3, Advanced: 4 },
  };
}
