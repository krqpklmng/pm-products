/** Expenses and recurring bills, same rules as V1 admin. */
export const EXP_CATS = ["Coach payouts", "Payroll", "Utilities", "Rent", "Repairs and maintenance", "Supplies", "Marketing", "Other"] as const;
export const expBalance = (e: { amount: number; paid?: number }) => Math.max(0, e.amount - (e.paid ?? 0));
export const expStatus = (amount: number, paid: number) => (paid >= amount ? "paid" : paid > 0 ? "partial" : "unpaid");
export const ymAdd = (ym: string, n: number) => { const [y, m] = ym.split("-").map(Number) as [number, number], d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00`); d.setDate(d.getDate() + n); return d.toLocaleDateString("en-CA"); };
/** Due date of a monthly bill in a month (day 31 = last day). */
export const recDue = (dueDay: number, ym: string) => { const [y, m] = ym.split("-").map(Number) as [number, number]; return `${ym}-${String(Math.min(dueDay || 1, new Date(y, m, 0).getDate())).padStart(2, "0")}`; };
/** First month of a new recurring bill: this month if its due day hasn't passed. */
export const recStart = (dueDay: number, today: string) => { const ym = today.slice(0, 7); return recDue(dueDay, ym) >= today ? ym : ymAdd(ym, 1); };
/** Months whose bill should be added now: `lead` days before due, catching up at most 3 months per run (V1 recRun). */
export function recPlan(r: { dueDay: number; lastMonth: string | null; startMonth?: string | null }, today: string, lead: number) {
  const out: { month: string; due: string }[] = [];
  let ym = r.lastMonth ? ymAdd(r.lastMonth, 1) : r.startMonth || today.slice(0, 7);
  for (let i = 0; i < 3; i++, ym = ymAdd(ym, 1)) { const due = recDue(r.dueDay, ym); if (addDays(due, -lead) > today) break; out.push({ month: ym, due }); }
  return out;
}
