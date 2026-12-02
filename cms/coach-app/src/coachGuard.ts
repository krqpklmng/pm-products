import type { Claims } from "@pm/shared";

export type CoachGuard = "loading" | "signed-out" | "wrong-venue" | "not-coach" | "ready";

/** Same rule as the web app's coachGuard: a login of this venue linked to a coach profile. */
export function coachGuard(s: { loading: boolean; user: { uid: string } | null; claims: Claims | null; coachId: string | null | undefined }, venue: string): CoachGuard {
  if (s.loading) return "loading";
  if (!s.user) return "signed-out";
  if (!s.claims?.t) return "not-coach";
  if (venue && s.claims.t !== venue.toLowerCase()) return "wrong-venue";
  if (s.coachId === undefined) return "loading";
  return s.coachId ? "ready" : "not-coach";
}
