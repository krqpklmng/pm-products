import type { Claims, LicenseMirror, Subscription } from "./types";

/** Anything with status, module expiries, limits and version: a Subscription or a LicenseMirror. */
export type ClaimsSource = Pick<Subscription | LicenseMirror, "status" | "version" | "limits"> & { modules: Record<string, { expiresAt: number }> };

export const MAX_CLAIMS_BYTES = 1000;
export class ClaimsTooLargeError extends Error {
  constructor(bytes: number) {
    super(`Custom claims are ${bytes} bytes; Firebase allows ${MAX_CLAIMS_BYTES}. Remove unused modules from this subscription.`);
    this.name = "ClaimsTooLargeError";
  }
}

/** Claims for one staff user. Suspended → every module expiry 0 (read-only everywhere). */
export function buildClaims({ tenantId, role, sub }: { tenantId: string; role: string; sub: ClaimsSource }): Claims {
  const suspended = sub.status === "suspended";
  const claims: Claims = {
    t: tenantId,
    r: role,
    lv: sub.version,
    m: Object.fromEntries(Object.entries(sub.modules).map(([id, g]) => [id, suspended ? 0 : Math.floor(g.expiresAt / 1000)])),
    lim: { courts: sub.limits.courts },
  };
  const bytes = new TextEncoder().encode(JSON.stringify(claims)).length;
  if (bytes > MAX_CLAIMS_BYTES) throw new ClaimsTooLargeError(bytes);
  return claims;
}
