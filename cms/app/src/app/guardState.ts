import type { Claims } from "@pm/shared";

export type GuardState = "loading" | "signed-out" | "no-claims" | "owner" | "ready";

export function guardState(s: { loading: boolean; user: { uid: string } | null; claims: Claims | null; platformOwner?: boolean }): GuardState {
  if (s.loading) return "loading";
  if (!s.user) return "signed-out";
  if (s.claims?.t) return "ready";
  return s.platformOwner ? "owner" : "no-claims";
}

/** Pages read `companies/{tenant}/...` on their first render, so the shell shows them only once live data runs for this venue. */
export function liveReady(claimsTenant: string, liveTenant: string | null, demo: boolean): boolean {
  return demo || liveTenant === claimsTenant;
}
