export const RETRY_MS = 60_000;

/** Refresh the ID token when the license mirror is newer than the token — once per version, then at most every minute. */
export function shouldRefresh(mirrorVersion: number, tokenLv: number, last: { version: number; at: number } | null, now: number): boolean {
  if (mirrorVersion <= tokenLv) return false;
  if (!last || last.version !== mirrorVersion) return true;
  return now - last.at > RETRY_MS;
}
