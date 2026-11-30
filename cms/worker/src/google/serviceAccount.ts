import { signJwt } from "./jwt";

export interface ServiceAccount { project_id: string; client_email: string; private_key: string }

export const parseServiceAccount = (json: string | undefined, name: string): ServiceAccount => {
  if (!json) throw new Error(`Missing secret ${name}. Run: wrangler secret put ${name}`);
  return JSON.parse(json) as ServiceAccount;
};

const cache = new Map<string, { token: string; exp: number }>();

/** OAuth access token for a service account (cached until 5 minutes before expiry). */
export async function accessToken(sa: ServiceAccount, scopes: string[]): Promise<string> {
  const key = sa.client_email + scopes.join(" ");
  const hit = cache.get(key);
  const now = Math.floor(Date.now() / 1000);
  if (hit && hit.exp - 300 > now) return hit.token;
  const assertion = await signJwt(
    { iss: sa.client_email, scope: scopes.join(" "), aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 },
    sa.private_key,
  );
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${assertion}`,
  });
  if (!r.ok) throw new Error(`Google token exchange failed: ${r.status} ${await r.text()}`);
  const j = (await r.json()) as { access_token: string; expires_in: number };
  cache.set(key, { token: j.access_token, exp: now + j.expires_in });
  return j.access_token;
}

export const SCOPES = {
  cloud: ["https://www.googleapis.com/auth/cloud-platform"],
  rtdb: ["https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/firebase.database"],
};

/** Firebase custom token (for signInWithCustomToken in the client). */
export async function customToken(sa: ServiceAccount, uid: string, claims: Record<string, unknown>): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return signJwt(
    { iss: sa.client_email, sub: sa.client_email, aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit", iat: now, exp: now + 3600, uid, claims },
    sa.private_key,
  );
}
