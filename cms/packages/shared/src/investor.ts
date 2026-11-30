/** Investor module math: shares, payouts, wear on assets (depreciation) and loan schedules. Money in centavos. */
import { ymAdd } from "./expenses";
import { peso } from "./money";
export const ASSET_CATS = ["Courts", "Building", "Lights", "Equipment", "Furniture", "Tech", "Other"] as const;
export const TAX_KINDS = ["Percentage tax", "VAT", "Income tax", "Local"] as const;

export interface Investor { id: string; name: string; share: number; isOwner?: boolean; note?: string | null; active?: boolean }
export interface Asset { id: string; name: string; category: string; cost: number; boughtOn: string; lifeMonths: number; disposedOn?: string | null; accountId?: string | null }
export interface Loan { id: string; lender: string; principal: number; ratePct: number; startOn: string; termMonths: number; note?: string | null; prepay?: { date: string; amount: number }[] }
export interface LoanMonth { ym: string; payment: number; interest: number; principal: number; balance: number }

/** "2026-11-26" → "2026-11" */
export const ymOf = (d: string) => d.slice(0, 7);
const ymDiff = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));

const activeOf = (L: Investor[]) => L.filter((i) => i.active !== false && i.share > 0);
/** Shares of active investors, rounded to 2 decimals (should be 100). */
export const sharesTotal = (L: Investor[]) => Math.round(activeOf(L).reduce((s, i) => s + i.share, 0) * 100) / 100;

/** Split a payout by share. Each line is floored; leftover centavos go one by one to the largest shares (ties: list order). */
export function splitByShare(total: number, L: Investor[]): { investorId: string; amount: number }[] {
  const A = activeOf(L), tot = A.reduce((s, i) => s + i.share, 0);
  if (!A.length || tot <= 0) return [];
  const lines = A.map((i) => ({ investorId: i.id, amount: Math.floor((total * i.share) / tot + 1e-9) }));
  let left = total - lines.reduce((s, x) => s + x.amount, 0);
  const order = A.map((i, k) => [i.share, k] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(([, k]) => k);
  for (let j = 0; left > 0; j = (j + 1) % order.length, left--) lines[order[j]!]!.amount++;
  return lines;
}

/** Straight line from the month after purchase for lifeMonths; the last month takes the remainder; nothing after disposal. */
export function depreciationFor(a: Asset, ym: string): number {
  if (a.lifeMonths <= 0 || a.cost <= 0) return 0;
  if (a.disposedOn && ym > ymOf(a.disposedOn)) return 0;
  const k = ymDiff(ymAdd(ymOf(a.boughtOn), 1), ym);
  if (k < 0 || k >= a.lifeMonths) return 0;
  const per = Math.floor(a.cost / a.lifeMonths);
  return k === a.lifeMonths - 1 ? a.cost - per * (a.lifeMonths - 1) : per;
}
/** Cost less all wear up to and including ym. */
export function bookValue(a: Asset, ym: string): number {
  const first = ymAdd(ymOf(a.boughtOn), 1), n = Math.min(a.lifeMonths, ymDiff(first, ym) + 1);
  let left = a.cost;
  for (let k = 0; k < n; k++) left -= depreciationFor(a, ymAdd(first, k));
  return Math.max(0, left);
}
export const depreciationIn =(L: Asset[], ym: string) => L.reduce((s, a) => s + depreciationFor(a, ym), 0);

/** What was spent to open: assets bought on or before the opening day. */
export const startupCost = (L: Asset[], openedOn: string | null) => (openedOn ? L.filter((a) => a.boughtOn <= openedOn).reduce((s, a) => s + a.cost, 0) : 0);

/** Fixed monthly payment from the month after startOn. An early payment lowers the balance and shortens the term. */
export function amortize(l: Loan): LoanMonth[] {
  const r = l.ratePct / 1200, n = l.termMonths, P = l.principal;
  if (P <= 0 || n <= 0) return [];
  const pay = r ? Math.round((P * r) / (1 - (1 + r) ** -n)) : Math.round(P / n);
  const pre = [...(l.prepay ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const out: LoanMonth[] = [];
  let bal = P, ym = ymOf(l.startOn), p = 0;
  for (let i = 0; bal > 0 && i < n; i++) {
    ym = ymAdd(ym, 1);
    const interest = Math.round(bal * r);
    let principal = Math.max(0, pay - interest);
    if (principal >= bal || i === n - 1) principal = bal;
    bal -= principal;
    for (; p < pre.length && ymOf(pre[p]!.date) <= ym; p++) bal -= Math.min(bal, pre[p]!.amount);
    out.push({ ym, payment: principal + interest, interest, principal, balance: bal });
  }
  return out;
}
export const loanMonth = (l: Loan, ym: string) => amortize(l).find((m) => m.ym === ym) ?? null;

export const capitalTotal = (L: { amount: number; status?: string }[]) => L.reduce((s, x) => s + (x.status === "void" ? 0 : x.amount), 0);

/** Patch to void a capital or payout record. Refuses a second void, so totals are reversed only once. */
export function voidPatch(x: { status?: string }, reason: string): { status: "void"; voidReason: string } {
  if (x.status === "void") throw new Error("Already voided.");
  const r = reason.trim();
  if (!r) throw new Error("Enter a reason.");
  return { status: "void", voidReason: r };
}

/** A payout's Ledger entry is voided with it only while it is still active and Ledger can be written; otherwise the payout voids alone. */
export const ledgerVoidNeeded = (entry: { status?: string } | null | undefined, ledger: "active" | "readonly" | "absent"): boolean => !!entry && entry.status !== "void" && ledger === "active";

/** Audit lines for who-owns-what writes. Admins read the audit log, so names, shares and notes stay out. */
export function ownersAudit(kind: "investor" | "capital" | "payout", action: string, x: { name?: string; share?: number; amount?: number; date?: string }): string {
  if (kind === "investor") return `investor ${action}`;
  const what = kind === "capital" ? "capital" : "investor payout";
  return `${what} ${action}: ${peso(x.amount ?? 0)} ${action === "voided" ? "from" : "on"} ${x.date ?? ""}`;
}