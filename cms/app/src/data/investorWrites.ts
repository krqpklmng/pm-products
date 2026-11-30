import { arrayUnion, doc, increment, serverTimestamp, writeBatch, type WriteBatch } from "firebase/firestore";
import { ledgerVoidNeeded, moduleState, ownersAudit, peso, todayISO, voidPatch, type Asset, type Investor, type Loan } from "@pm/shared";
import { toast } from "@pm/ui";
import { auth, db } from "@/firebase/init";
import { col, ref, useLive } from "./live";
import { entryInBatch, entryStatus, voidEntryInBatch } from "./ledger";
import { useSession } from "@/stores/session";
import { audit, saveSettings } from "./writes";

export interface Capital { id: string; investorId: string; amount: number; date: string; note: string | null; status: "active" | "void"; voidReason?: string }
export interface Payout { id: string; date: string; total: number; accountId: string | null; accountName: string | null; lines: { investorId: string; amount: number }[]; note: string | null; status: "active" | "void"; ledgerEntryId: string | null; voidReason?: string }
export interface Tax { id: string; month: string; amount: number; kind: string; note: string | null }
export interface Goals { monthlyIncome?: number | null; utilizationPct?: number | null; marginPct?: number | null; capitalTotal?: number; capitalChangedOn?: string; payoutsByMonth?: Record<string, number> }

const me = () => auth.currentUser?.uid ?? "demo";
const T = () => { const t = useLive.getState().tenant; if (!t) throw new Error("Not signed in to a venue."); return t; };
const goals = () => ref(T(), "settings", "goals");
const ym = (d: string) => d.slice(0, 7).replace("-", "");
/** Offline-first like sales: the write queues and syncs later; a refusal shows a toast. */
const send = (b: WriteBatch, what: string) => { b.commit().catch((x: Error) => toast(`${what} didn't save: ${x.message}`, "error")); };
const needDate = (d: string) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error("Pick a date."); if (d > todayISO()) throw new Error("Pick today or an earlier date."); };
const needAmount = (n: number) => { if (!Number.isInteger(n) || n <= 0) throw new Error("Enter an amount above ₱0."); };

export function saveInvestor(x: Investor | null, v: Omit<Investor, "id">): string {
  if (!v.name.trim()) throw new Error("Enter a name.");
  if (!(v.share >= 0 && v.share <= 100)) throw new Error("Enter a share from 0 to 100%.");
  const b = writeBatch(db), r = x ? ref(T(), "investors", x.id) : doc(col(T(), "investors"));
  const d = { name: v.name.trim(), share: Math.round(v.share * 100) / 100, isOwner: !!v.isOwner, note: v.note?.trim() || null, active: v.active !== false, updatedAt: serverTimestamp() };
  b.set(r, x ? d : { ...d, createdBy: me(), createdAt: serverTimestamp() }, { merge: true });
  audit(b, ownersAudit("investor", x ? "edited" : "added", d), null, "money", "investor", r.id);
  send(b, "The investor");
  return r.id;
}

export function addCapital(v: { investorId: string; amount: number; date: string; note: string }) {
  needAmount(v.amount); needDate(v.date);
  if (!v.investorId) throw new Error("Pick an investor.");
  const b = writeBatch(db), r = doc(col(T(), "capital"));
  b.set(r, { investorId: v.investorId, amount: v.amount, date: v.date, note: v.note.trim() || null, status: "active", by: me(), createdAt: serverTimestamp() });
  b.set(goals(), { capitalTotal: increment(v.amount), capitalChangedOn: v.date }, { merge: true });
  audit(b, ownersAudit("capital", "added", v), null, "money", "capital", r.id);
  send(b, "The capital");
}
export function voidCapital(x: Capital, reason: string) {
  const p = voidPatch(x, reason), b = writeBatch(db);
  b.update(ref(T(), "capital", x.id), { ...p, voidedBy: me(), voidedAt: serverTimestamp() });
  b.set(goals(), { capitalTotal: increment(-x.amount), capitalChangedOn: todayISO() }, { merge: true });
  audit(b, ownersAudit("capital", "voided", x), null, "money", "capital", x.id);
  send(b, "The void");
}

export function recordPayout(v: { date: string; total: number; accountId: string | null; accountName: string | null; lines: { investorId: string; amount: number }[]; note: string }) {
  needAmount(v.total); needDate(v.date);
  const lines = v.lines.filter((l) => l.amount !== 0);
  if (lines.some((l) => !Number.isInteger(l.amount) || l.amount < 0)) throw new Error("Each line must be ₱0 or more.");
  const sum = lines.reduce((s, l) => s + l.amount, 0);
  if (sum !== v.total) throw new Error(`Lines add up to ${peso(sum)}. The total is ${peso(v.total)}.`);
  const b = writeBatch(db), r = doc(col(T(), "payouts"));
  const ledgerEntryId = v.accountId ? entryInBatch(b, { kind: "other", label: "Investor payout", from: v.accountId, to: null, amount: v.total, fee: 0, date: v.date }) : null; // no note: admins read the Ledger
  b.set(r, { date: v.date, dateKey: v.date.replaceAll("-", ""), total: v.total, accountId: v.accountId, accountName: v.accountName, lines, note: v.note.trim() || null, status: "active", ledgerEntryId, by: me(), createdAt: serverTimestamp() });
  b.set(goals(), { payoutsByMonth: { [ym(v.date)]: increment(v.total) } }, { merge: true });
  audit(b, ownersAudit("payout", "recorded", { amount: v.total, date: v.date }), null, "money", "payout", r.id);
  send(b, "The payout");
}
export function voidPayout(x: Payout, reason: string) {
  const p = voidPatch(x, reason), t = T();
  // the Ledger entry may already be void (voided on the Ledger page) or Ledger may have expired: then the payout voids alone
  (x.ledgerEntryId ? entryStatus(x.ledgerEntryId) : Promise.resolve(null)).then((e) => {
    const { license, now } = useSession.getState(), b = writeBatch(db);
    b.update(ref(t, "payouts", x.id), { ...p, voidedBy: me(), voidedAt: serverTimestamp() });
    if (x.ledgerEntryId && ledgerVoidNeeded(e, license ? moduleState(license, "ledger", now) : "active")) voidEntryInBatch(b, x.ledgerEntryId, `Payout voided: ${p.voidReason}`);
    b.set(goals(), { payoutsByMonth: { [ym(x.date)]: increment(-x.total) } }, { merge: true });
    audit(b, ownersAudit("payout", "voided", { amount: x.total, date: x.date }), null, "money", "payout", x.id);
    send(b, "The void");
  }).catch((e: Error) => toast(`The void didn't save: ${e.message}`, "error"));
}
export function saveAsset(x: Asset | null, v: Omit<Asset, "id">) {
  if (!v.name.trim()) throw new Error("Enter a name.");
  needAmount(v.cost); needDate(v.boughtOn);
  if (!Number.isInteger(v.lifeMonths) || v.lifeMonths < 1) throw new Error("Enter a life of 1 month or more.");
  if (v.disposedOn && v.disposedOn < v.boughtOn) throw new Error("Disposed on can't be before bought on.");
  const b = writeBatch(db), r = x ? ref(T(), "assets", x.id) : doc(col(T(), "assets"));
  const pay = !x && v.accountId ? entryInBatch(b, { kind: "other", label: `Asset bought, ${v.name.trim()}`, from: v.accountId, to: null, amount: v.cost, fee: 0, date: v.boughtOn }) : null;
  const d = { name: v.name.trim(), category: v.category, cost: v.cost, boughtOn: v.boughtOn, lifeMonths: v.lifeMonths, disposedOn: v.disposedOn || null, updatedAt: serverTimestamp() };
  b.set(r, x ? d : { ...d, accountId: v.accountId || null, ledgerEntryId: pay, createdBy: me(), createdAt: serverTimestamp() }, { merge: true });
  audit(b, `asset ${x ? "edited" : "added"}: ${d.name}, ${peso(d.cost)}, ${d.lifeMonths} months${d.disposedOn ? `, disposed ${d.disposedOn}` : ""}`, null, "money", "asset", r.id);
  send(b, "The asset");
}
export function deleteAsset(x: Asset) {
  const b = writeBatch(db); b.delete(ref(T(), "assets", x.id));
  audit(b, `asset removed: ${x.name}, ${peso(x.cost)}`, null, "money", "asset", x.id);
  send(b, "The removal");
}

export function saveLoan(x: Loan | null, v: Omit<Loan, "id" | "prepay">) {
  if (!v.lender.trim()) throw new Error("Enter the lender.");
  needAmount(v.principal);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.startOn)) throw new Error("Pick the start date.");
  if (!(v.ratePct >= 0 && v.ratePct <= 100)) throw new Error("Enter a yearly rate from 0 to 100%.");
  if (!Number.isInteger(v.termMonths) || v.termMonths < 1) throw new Error("Enter a term of 1 month or more.");
  const b = writeBatch(db), r = x ? ref(T(), "loans", x.id) : doc(col(T(), "loans"));
  const d = { lender: v.lender.trim(), principal: v.principal, ratePct: v.ratePct, startOn: v.startOn, termMonths: v.termMonths, note: v.note?.trim() || null, updatedAt: serverTimestamp() };
  b.set(r, x ? d : { ...d, prepay: [], createdBy: me(), createdAt: serverTimestamp() }, { merge: true });
  audit(b, `loan ${x ? "edited" : "added"}: ${d.lender}, ${peso(d.principal)} at ${d.ratePct}% for ${d.termMonths} months`, null, "money", "loan", r.id);
  send(b, "The loan");
}
export function addPrepay(l: Loan, v: { date: string; amount: number }) {
  needAmount(v.amount); needDate(v.date);
  const b = writeBatch(db);
  b.update(ref(T(), "loans", l.id), { prepay: arrayUnion({ date: v.date, amount: v.amount }), updatedAt: serverTimestamp() });
  audit(b, `loan paid early: ${l.lender}, ${peso(v.amount)} on ${v.date}`, null, "money", "loan", l.id);
  send(b, "The early payment");
}
export function deleteLoan(l: Loan) {
  const b = writeBatch(db); b.delete(ref(T(), "loans", l.id));
  audit(b, `loan removed: ${l.lender}, ${peso(l.principal)}`, null, "money", "loan", l.id);
  send(b, "The removal");
}

export function saveTax(x: Tax | null, v: Omit<Tax, "id">) {
  if (!/^\d{4}-\d{2}$/.test(v.month)) throw new Error("Pick the month.");
  needAmount(v.amount);
  const b = writeBatch(db), r = x ? ref(T(), "taxes", x.id) : doc(col(T(), "taxes"));
  b.set(r, { month: v.month, amount: v.amount, kind: v.kind, note: v.note?.trim() || null, updatedAt: serverTimestamp(), ...(x ? {} : { createdBy: me(), createdAt: serverTimestamp() }) }, { merge: true });
  audit(b, `tax ${x ? "edited" : "added"}: ${v.kind} ${peso(v.amount)} for ${v.month}`, null, "money", "tax", r.id);
  send(b, "The tax");
}
export function deleteTax(x: Tax) {
  const b = writeBatch(db); b.delete(ref(T(), "taxes", x.id));
  audit(b, `tax removed: ${x.kind} ${peso(x.amount)} for ${x.month}`, null, "money", "tax", x.id);
  send(b, "The removal");
}

export function saveGoals(v: { monthlyIncome: number | null; utilizationPct: number | null; marginPct: number | null }) {
  for (const p of [v.utilizationPct, v.marginPct]) if (p != null && !(p >= 0 && p <= 100)) throw new Error("Enter a percent from 0 to 100.");
  if (v.monthlyIncome != null && !(v.monthlyIncome >= 0)) throw new Error("Enter an income goal of ₱0 or more.");
  const b = writeBatch(db);
  b.set(goals(), { ...v, updatedAt: serverTimestamp() }, { merge: true });
  audit(b, `goals saved: income ${v.monthlyIncome != null ? peso(v.monthlyIncome) : "none"}, court use ${v.utilizationPct ?? "none"}%, margin ${v.marginPct ?? "none"}%`, null, "settings", "settings", "goals");
  send(b, "The goals");
}

export function saveVenueFacts(v: { openedOn: string | null; investorAdmins: boolean }) {
  if (v.openedOn) needDate(v.openedOn);
  // demo settings live in memory (no settings/main listener)
  if (import.meta.env.MODE === "demo") useLive.setState((s) => ({ settings: { ...s.settings, openedOn: v.openedOn, investorAdmins: v.investorAdmins } }));
  saveSettings({ openedOn: v.openedOn, investorAdmins: v.investorAdmins }, `venue facts: opened ${v.openedOn ?? "not set"}, admins ${v.investorAdmins ? "see" : "don't see"} who owns what`).catch((x: Error) => toast(`Venue facts didn't save: ${x.message}`, "error"));
}
