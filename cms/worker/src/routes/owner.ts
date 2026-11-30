import { fail, ok, type Result } from "./http";

/** One-time: marks the signed-in pm-licensing user as platform owner (pa: true) when the setup key matches.
 *  Remove the OWNER_SETUP_KEY secret afterwards. */
export async function handleOwnerClaim(
  b: { setupKey?: string }, user: { uid: string; email?: string }, setupKey: string | undefined,
  setClaims: (uid: string, c: Record<string, unknown>) => Promise<void>,
): Promise<Result> {
  if (!setupKey || setupKey.length < 12 || b.setupKey !== setupKey) return fail(403, "bad_setup_key");
  await setClaims(user.uid, { pa: true });
  return ok({ owner: user.email ?? user.uid });
}
