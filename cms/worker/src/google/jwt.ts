/** Minimal RS256 JWT sign/verify with WebCrypto (works in Workers and Node 22). */
export interface Jwk extends JsonWebKey { kid: string }
export type JwtPayload = Record<string, unknown> & { iss?: string; aud?: string; sub?: string; exp?: number; iat?: number };

const enc = new TextEncoder();
export const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === "string" ? enc.encode(b) : b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = "";
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const ALG = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } as const;

const keyCache = new Map<string, Promise<CryptoKey>>();
function importPem(pem: string) {
  let k = keyCache.get(pem);
  if (!k) {
    const der = unb64url(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "").replace(/\+/g, "-").replace(/\//g, "_"));
    k = crypto.subtle.importKey("pkcs8", der, ALG, false, ["sign"]);
    keyCache.set(pem, k);
  }
  return k;
}

export async function signJwt(payload: JwtPayload, privateKeyPem: string, kid?: string): Promise<string> {
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT", ...(kid ? { kid } : {}) }));
  const body = b64url(JSON.stringify(payload));
  const sig = await crypto.subtle.sign(ALG, await importPem(privateKeyPem), enc.encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(sig)}`;
}

export async function verifyJwt(token: string, jwks: Jwk[], expect: { aud: string; iss: string }): Promise<JwtPayload> {
  const [h, p, s] = token.split(".");
  if (!h || !p || !s) throw new Error("malformed token");
  const header = JSON.parse(new TextDecoder().decode(unb64url(h))) as { alg: string; kid?: string };
  if (header.alg !== "RS256") throw new Error("unsupported alg");
  const jwk = jwks.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("unknown key id");
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, ALG, false, ["verify"]);
  if (!(await crypto.subtle.verify(ALG, key, unb64url(s), enc.encode(`${h}.${p}`)))) throw new Error("bad signature");
  const payload = JSON.parse(new TextDecoder().decode(unb64url(p))) as JwtPayload;
  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== expect.aud) throw new Error("wrong audience");
  if (payload.iss !== expect.iss) throw new Error("wrong issuer");
  if (!payload.exp || payload.exp < now - 30) throw new Error("token expired");
  if (payload.iat && payload.iat > now + 300) throw new Error("token issued in the future");
  if (!payload.sub) throw new Error("no subject");
  return payload;
}
