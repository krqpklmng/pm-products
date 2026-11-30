/** Look of the public booking page, kept in settings/public.bookingPage. A media number is when that image was saved. */
export type BookingMediaId = "logo" | "hero" | "bg";
export interface BookingPage {
  theme: "ocean" | "court" | "berry" | "brick" | "grape" | "slate" | "custom";
  color?: string; headline?: string; phone?: string;
  media?: Partial<Record<BookingMediaId, number>>;
}
export interface Palette { deep: string; mid: string; light: string; free: string; cta: string; brand: string; soft: string; taken: string; onCta: string }
type Base = [deep: string, mid: string, light: string, free: string, cta: string];

export const PRESETS: Record<Exclude<BookingPage["theme"], "custom">, Base> = {
  ocean: ["#0b2f9b", "#0d63a8", "#1488b0", "#d8eef7", "#ff8375"],
  court: ["#07402f", "#0f6b45", "#1f8a58", "#e2f3e4", "#ffd24a"],
  berry: ["#4a1240", "#8a2350", "#b03a5e", "#fbe3ea", "#ffc75c"],
  brick: ["#54201a", "#8f3526", "#b1513a", "#fae5dd", "#8fd6c4"],
  grape: ["#2f1660", "#5d2f92", "#7c4bb0", "#ece3f7", "#ffb54d"],
  slate: ["#16263b", "#2b455f", "#45677f", "#e1ebf1", "#ff9f7a"],
};
export const HEX_COLOR = /^#[0-9a-f]{6}$/i;

const WHITE = "#ffffff", BLACK = "#000000";
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const mix = (a: string, b: string, t: number) => { const y = rgb(b); return "#" + rgb(a).map((v, i) => Math.round(v + (y[i]! - v) * t).toString(16).padStart(2, "0")).join(""); };
function lum(h: string) {
  const [r, g, b] = rgb(h).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG contrast ratio of two #rrggbb colors. */
export function contrast(a: string, b: string) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
function darkTo(c: string, bg: string, ratio: number) { for (let i = 0; i < 60 && contrast(c, bg) < ratio; i++) c = mix(c, BLACK, 0.05); return c; }
function hue(h: string) {
  const [r, g, b] = rgb(h), M = Math.max(r, g, b), d = M - Math.min(r, g, b);
  return !d ? 210 : ((M === r ? (g - b) / d : M === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360;
}
function fromColor(c: string): Base {
  const mid = darkTo(c, WHITE, 5.6), u = hue(c);
  return [mix(mid, "#050a24", 0.5), mid, mix(mid, WHITE, 0.16), mix(mid, WHITE, 0.86), u < 50 || u > 320 ? "#ffd35c" : "#ff8375"];
}

/** Every color the page needs, adjusted so text stays readable. Unknown themes and bad colors become ocean. */
export function bookingPalette(p?: Partial<BookingPage>): Palette {
  const custom = p?.theme === "custom" && HEX_COLOR.test(p.color ?? "");
  const key = p?.theme && p.theme !== "custom" && Object.hasOwn(PRESETS, p.theme) ? p.theme : "ocean";
  const [deep, mid, light, free, cta] = custom ? fromColor(p!.color!.toLowerCase()) : PRESETS[key];
  let brand = darkTo(darkTo(mid, WHITE, 5.2), free, 4.6);
  while (contrast(brand, mix(brand, WHITE, 0.91)) < 4.6 && brand !== BLACK) brand = mix(brand, BLACK, 0.05);
  return { deep, mid, light: darkTo(light, WHITE, 4.2), free, cta, brand, soft: mix(brand, WHITE, 0.91), taken: mix(deep, BLACK, 0.18), onCta: contrast(cta, WHITE) >= 4.5 ? WHITE : mix(deep, BLACK, 0.45) };
}
