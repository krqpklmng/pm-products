import { verifyJwt, type Jwk, type JwtPayload } from "./jwt";

const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let cached: { keys: Jwk[]; exp: number } | null = null;

async function keys(): Promise<Jwk[]> {
  if (cached && cached.exp > Date.now()) return cached.keys;
  const r = await fetch(JWKS_URL);
  const maxAge = Number(/max-age=(\d+)/.exec(r.headers.get("cache-control") ?? "")?.[1] ?? 3600);
  const j = (await r.json()) as { keys: Jwk[] };
  cached = { keys: j.keys, exp: Date.now() + maxAge * 1000 };
  return j.keys;
}

/** Verifies a Firebase Auth ID token issued by `projectId`. */
export async function verifyIdToken(token: string, projectId: string): Promise<JwtPayload> {
  return verifyJwt(token, await keys(), { aud: projectId, iss: `https://securetoken.google.com/${projectId}` });
}
