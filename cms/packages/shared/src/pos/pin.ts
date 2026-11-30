/** Daily PIN, identical to V1: PBKDF2-SHA256, 100,000 iterations, UUID salt, lowercase hex. */
export interface PinDoc { dateKey: string; salt: string; hash: string }

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

export async function hashPin(pin: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100_000 }, key, 256));
}

export const newPin = () => String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, "0");

export const isPinForToday = (d: PinDoc | null | undefined, todayKey: string) => !!d && d.dateKey === todayKey;

/** 5 wrong tries → locked for 60 seconds (same as V1). */
export class PinGuard {
  private bad = 0;
  private lockUntil = 0;
  async check(pin: string, doc: PinDoc, now = Date.now()): Promise<"ok" | "wrong" | "locked"> {
    if (now < this.lockUntil) return "locked";
    if ((await hashPin(pin, doc.salt)) === doc.hash) { this.bad = 0; return "ok"; }
    if (++this.bad >= 5) { this.lockUntil = now + 60_000; this.bad = 0; }
    return "wrong";
  }
}
