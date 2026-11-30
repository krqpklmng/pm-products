import { describe, expect, it } from "vitest";
import { signJwt, verifyJwt, type Jwk } from "../src/google/jwt";

async function keypair() {
  const k = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"],
  )) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", k.privateKey) as ArrayBuffer);
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...pkcs8))}\n-----END PRIVATE KEY-----\n`;
  const jwk = { ...(await crypto.subtle.exportKey("jwk", k.publicKey)), kid: "k1" } as Jwk;
  return { pem, jwk };
}

describe("JWT RS256", () => {
  it("signs and verifies; rejects wrong audience and expiry", async () => {
    const { pem, jwk } = await keypair();
    const now = Math.floor(Date.now() / 1000);
    const tok = await signJwt({ iss: "https://securetoken.google.com/p1", aud: "p1", sub: "u1", iat: now, exp: now + 600, t: "pkl" }, pem, "k1");
    const payload = await verifyJwt(tok, [jwk], { aud: "p1", iss: "https://securetoken.google.com/p1" });
    expect(payload.sub).toBe("u1");
    expect(payload.t).toBe("pkl");
    await expect(verifyJwt(tok, [jwk], { aud: "p2", iss: "https://securetoken.google.com/p2" })).rejects.toThrow(/audience/);
    const old = await signJwt({ iss: "https://securetoken.google.com/p1", aud: "p1", sub: "u1", iat: now - 7200, exp: now - 3600 }, pem, "k1");
    await expect(verifyJwt(old, [jwk], { aud: "p1", iss: "https://securetoken.google.com/p1" })).rejects.toThrow(/expired/);
  });
});
