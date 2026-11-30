const DAY = 86_400_000;
const MANILA = 8 * 3_600_000;

/** "PKL Pickleball Box!" → "pkl-pickleball-box" (max 30 chars). */
export function slugify(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30).replace(/-+$/, "");
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\r\n");
}

export function downloadCsv(name: string, rows: (string | number | null | undefined)[][]) {
  const blob = new Blob(["﻿" + toCsv(rows)], { type: "text/csv;charset=utf-8" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

type Tree = Record<string, Record<string, Record<string, unknown>>> | null | undefined;
/** Live device sessions: sessions/{tenant}/{product}/{device}. */
export function countSessions(tree: Tree): { total: number; byTenant: Record<string, number> } {
  const byTenant: Record<string, number> = {};
  let total = 0;
  for (const [t, products] of Object.entries(tree ?? {})) {
    const n = Object.values(products ?? {}).reduce((s, devs) => s + Object.keys(devs ?? {}).length, 0);
    byTenant[t] = n;
    total += n;
  }
  return { total, byTenant };
}

/** Manila calendar day of a timestamp. */
export const isoDay = (ms: number) => new Date(ms + MANILA).toISOString().slice(0, 10);
/** Manila midnight at the start of `iso`. */
export const fromIsoDay = (iso: string) => Date.parse(iso + "T00:00:00Z") - MANILA;
/** A module "expiring on Dec 1" stays usable all of Dec 1: expiresAt = midnight after that day. */
export const expiryFromDay = (iso: string) => fromIsoDay(iso) + DAY;
export const dayFromExpiry = (ms: number) => isoDay(ms - 1);
export const addDays = (iso: string, n: number) => isoDay(fromIsoDay(iso) + n * DAY);
export const todayIso = () => isoDay(Date.now());

export const fmtDay = (ms: number) => new Date(ms - 1).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric" });
export const daysLeft = (expiresAt: number, now = Date.now()) => Math.ceil((expiresAt - now) / DAY);
/** Plain date of a timestamp (payments, logins). */
export const fmtDate = (ms: number) => new Date(ms).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric" });
