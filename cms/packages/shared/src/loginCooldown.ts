/** Wrong-password cooldown on the staff sign-in page (per device, UX only; Firebase does the real blocking). */
export const LOGIN_FREE_TRIES = 5;
const STEPS_MS = [30_000, 60_000, 5 * 60_000, 15 * 60_000];

export interface LoginFails { fails: number; until: number }

/** Lock length after `fails` wrong tries in a row: none for the first 4, then 30s, 1m, 5m, 15m (and 15m after that). */
export function cooldownMs(fails: number): number {
  if (fails < LOGIN_FREE_TRIES) return 0;
  return STEPS_MS[Math.min(fails - LOGIN_FREE_TRIES, STEPS_MS.length - 1)]!;
}

/** State after one more wrong try at `now`. */
export function recordFail(s: LoginFails, now: number): LoginFails {
  const fails = s.fails + 1;
  const ms = cooldownMs(fails);
  return { fails, until: ms ? now + ms : 0 };
}
