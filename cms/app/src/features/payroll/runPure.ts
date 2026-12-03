import type { Adjustment, RunLine } from "@pm/shared";

export interface Earning { key: string; label: string; minutes: number; rate: number; amount: number }

/** Payslip earnings rows. Rate is what the line effectively paid per hour (multiplier included). */
export const earnings = (l: RunLine, label: (k: RunLine["buckets"][number]["key"]) => string): Earning[] =>
  l.buckets.filter((b) => b.minutes > 0 || b.amount !== 0).map((b) => ({ key: b.key, label: label(b.key), minutes: b.minutes, rate: b.minutes ? Math.round((b.amount / b.minutes) * 60) : 0, amount: b.amount }));

/** "Holiday pay (not worked)" quick pick: hours x hourly rate, in centavos. */
export const holidayPay = (hours: number, rate: number): number => Math.round(hours * rate);

/** Typed pesos ("1,250.5") to centavos; null when not a positive amount. */
export const parsePesos = (s: string): number | null => {
  const n = Number(s.replace(/,/g, "").trim());
  return s.trim() && Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
};

export const adjTotal = (a: Adjustment[]): number => a.reduce((n, x) => n + x.amount, 0);

export const runTotals = (lines: RunLine[]) => ({
  hours: lines.reduce((n, l) => n + l.minutes, 0),
  gross: lines.reduce((n, l) => n + l.gross, 0),
  adj: lines.reduce((n, l) => n + adjTotal(l.adjustments), 0),
  net: lines.reduce((n, l) => n + l.net, 0),
});
