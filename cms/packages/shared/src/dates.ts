/** Business dates are Manila days. ISO day = "YYYY-MM-DD", key = "YYYYMMDD". */
const manilaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" });

export const todayISO = (d: Date = new Date()): string => manilaDay.format(d);
export const dateKey = (d: Date = new Date()): string => todayISO(d).replaceAll("-", "");

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m 1–12

export function isoPlus(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** Last day of a period starting on `start` (both days included). Jan 31 + 1 month → Feb 28. */
export function planEnd(start: string, n: number, unit: "days" | "months"): string {
  const len = Math.max(1, Math.round(+n || 1));
  if (unit === "days") return isoPlus(start, len - 1);
  const [y, m, d] = start.split("-").map(Number) as [number, number, number];
  const k = m - 1 + len, ty = y + Math.floor(k / 12), tm = (k % 12) + 1, dim = daysIn(ty, tm);
  return d > dim ? ymd(ty, tm, dim) : isoPlus(ymd(ty, tm, d), -1);
}
