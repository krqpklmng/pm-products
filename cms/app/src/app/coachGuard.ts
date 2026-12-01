import type { Claims } from "@pm/shared";

export type CoachGuard = "loading" | "signed-out" | "wrong-venue" | "not-coach" | "ready";

/** Who may open /:tenant/coach: a login of this venue linked to a coach profile (coachId undefined = still loading). */
export function coachGuard(s: { loading: boolean; user: { uid: string } | null; claims: Claims | null; coachId: string | null | undefined }, routeTenant: string): CoachGuard {
  if (s.loading) return "loading";
  if (!s.user) return "signed-out";
  if (!s.claims?.t) return "not-coach";
  if (s.claims.t !== routeTenant.toLowerCase()) return "wrong-venue";
  if (s.coachId === undefined) return "loading";
  return s.coachId ? "ready" : "not-coach";
}
