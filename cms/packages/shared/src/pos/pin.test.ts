import { describe, expect, it } from "vitest";
import { hashPin, isPinForToday, newPin, PinGuard } from "./pin";

describe("daily PIN (same hashing as V1)", () => {
  it("PBKDF2-SHA256 100k matches a reference value", async () => {
    expect(await hashPin("123456", "5f0c-salt")).toBe("bce09317c237e2a8bb71af5c6f8a9b38c677823be679d99509cbde36766f9ac3");
  });
  it("newPin is 6 digits", () => {
    for (let i = 0; i < 20; i++) expect(newPin()).toMatch(/^\d{6}$/);
  });
  it("isPinForToday", () => {
    expect(isPinForToday({ dateKey: "20261123", salt: "s", hash: "h" }, "20261123")).toBe(true);
    expect(isPinForToday({ dateKey: "20261122", salt: "s", hash: "h" }, "20261123")).toBe(false);
    expect(isPinForToday(null, "20261123")).toBe(false);
  });
  it("PinGuard locks for 60 s after 5 wrong tries", async () => {
    const hash = await hashPin("111111", "s");
    const g = new PinGuard();
    const doc = { dateKey: "d", salt: "s", hash };
    for (let i = 0; i < 4; i++) expect(await g.check("000000", doc, 1000)).toBe("wrong");
    expect(await g.check("000000", doc, 1000)).toBe("wrong");
    expect(await g.check("111111", doc, 30_000)).toBe("locked");
    expect(await g.check("111111", doc, 61_001)).toBe("ok");
  });
});
