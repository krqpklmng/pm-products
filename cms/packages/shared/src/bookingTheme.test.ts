import { describe, expect, it } from "vitest";
import { bookingPalette, contrast, PRESETS, type BookingPage } from "./bookingTheme";

const WHITE = "#ffffff";
describe("booking page theme", () => {
  it.each([...Object.keys(PRESETS).map((theme) => ({ theme })), ...["#ffffff", "#000000", "#f2e205", "#ff0000", "#7a2ea8", "#808080", "#00ffcc"].map((color) => ({ theme: "custom", color }))] as Partial<BookingPage>[])("is readable: %o", (p) => {
    const t = bookingPalette(p);
    for (const bg of [t.deep, t.mid, t.brand, t.taken]) expect(contrast(bg, WHITE)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.cta, t.onCta)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.free, t.brand)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.soft, t.brand)).toBeGreaterThanOrEqual(4.5);
  });
  it("keeps white text readable on the light end of the background", () => {
    for (const p of [...Object.keys(PRESETS).map((theme) => ({ theme })), { theme: "custom", color: "#ffffff" }, { theme: "custom", color: "#f2e205" }] as Partial<BookingPage>[]) expect(contrast(bookingPalette(p).light, WHITE)).toBeGreaterThanOrEqual(4);
  });
  it("falls back to ocean", () => {
    for (const p of [undefined, { theme: "nope" }, { theme: "constructor" }, { theme: "custom", color: "red" }, { theme: "custom" }]) expect(bookingPalette(p as never)).toEqual(bookingPalette({ theme: "ocean" }));
  });
});
