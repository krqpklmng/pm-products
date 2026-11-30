/** Staff log in with venue code + username. Firebase Auth email = username@venue.pos (V1 convention). */
const VENUE = /^[a-z0-9][a-z0-9-]{1,30}$/;
const USER = /^[a-z0-9._-]{1,40}$/;

export const normalizeVenue = (v: string): string => v.trim().toLowerCase();

export function toStaffEmail(venue: string, username: string): string {
  const v = normalizeVenue(venue);
  const u = username.trim().toLowerCase();
  if (!VENUE.test(v)) throw new Error("Enter your venue code (letters, numbers and dashes).");
  if (!USER.test(u)) throw new Error("Enter your username.");
  return `${u}@${v}.pos`;
}

/** "juan@pkl.pos" → "pkl"; anything else → null. */
export function tenantFromEmail(email: string | null | undefined): string | null {
  const m = /^[^@]+@([a-z0-9-]+)\.pos$/.exec(email ?? "");
  return m?.[1] ?? null;
}
