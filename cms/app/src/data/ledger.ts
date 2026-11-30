import { useEffect, useMemo } from "react";
import { create } from "zustand";
import { doc, getDoc, getDocFromCache, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, where, writeBatch, type Unsubscribe, type WriteBatch } from "firebase/firestore";
import { ACCOUNT_TYPES, buildLedger, PAY_SOURCES, peso, todayISO, type EntryKind, type LedgerAccount, type LedgerEntry, type LedgerOpenings, type LPayment, type LRestock, type LShift, type LVoid, type PaySource } from "@pm/shared";
import { toast } from "@pm/ui";
import { auth, db } from "@/firebase/init";
import { onSignedOut } from "@/lib/signOutHooks";
import { useModuleActive } from "@/lib/modules";
import { useShiftSummary } from "@/features/shift/ShiftSheets";
import { col, ref, useLive, type Shift } from "./live";
import { useLiveDoc, useLiveQuery } from "./useQuery";
import { audit } from "./writes";

const DEMO = import.meta.env.MODE === "demo";
const me = () => auth.currentUser?.uid ?? "demo";
const meName = () => useLive.getState().staffName || null;
const T = () => { const t = useLive.getState().tenant; if (!t) throw new Error("Not signed in to a venue."); return t; };
export const bySort = (a: LedgerAccount, b: LedgerAccount) => (a.sort ?? 99) - (b.sort ?? 99) || a.name.localeCompare(b.name);

/** Accounts only (no balances), so any staff screen can offer "Paid from". Empty when the module is off or not set up. */
export const useLedger = create<{ tenant: string | null; accounts: LedgerAccount[]; loaded: boolean }>(() => ({ tenant: null, accounts: [], loaded: false }));
let un: Unsubscribe | null = null;
onSignedOut(() => { un?.(); un = null; useLedger.setState(useLedger.getInitialState(), true); });
export function useLedgerAccounts(): LedgerAccount[] {
  const on = useModuleActive("ledger"), tenant = useLive((s) => s.tenant), accounts = useLedger((s) => s.accounts);
  useEffect(() => {
    if (DEMO) return;
    if (!on || !tenant) { if (un) { un(); un = null; useLedger.setState(useLedger.getInitialState(), true); } return; }
    if (un && useLedger.getState().tenant === tenant) return;
    un?.(); useLedger.setState({ tenant, accounts: [], loaded: false });
    un = onSnapshot(col(tenant, "ledgerAccounts"), (s) => useLedger.setState({ accounts: s.docs.map((d) => ({ ...(d.data() as LedgerAccount), id: d.id })).sort(bySort), loaded: true }), () => useLedger.setState({ loaded: true }));
  }, [on, tenant]);
  return on ? accounts : NONE;
}
const NONE: LedgerAccount[] = [];

// ---- "Paid from": a plain source (drawer, gcash, bank, owner) or "acc:<id>" for any other ledger account ----
export type PayFrom = PaySource | `acc:${string}`;
export const payFromOf = (p?: { source?: PaySource | null; accountId?: string | null } | null): PayFrom | "" => (!p?.source ? "" : p.accountId && !(p.accountId in PAY_SOURCES) ? `acc:${p.accountId}` : p.source);
export const needsRef = (v: string) => { const r = v && resolveFrom(v as PayFrom); return !!r && (r.source === "gcash" || r.source === "bank"); };
/** What to save on the payment. Petty cash and other accounts use V1's "owner" source plus the account, so V1 reports still read it. */
export function resolveFrom(v: PayFrom): { source: PaySource; accountId: string | null; accountName: string | null } {
  const A = useLedger.getState().accounts;
  if (!v.startsWith("acc:")) { const a = A.find((x) => x.id === v); return { source: v as PaySource, accountId: a?.id ?? null, accountName: a?.name ?? null }; }
  const a = A.find((x) => x.id === v.slice(4));
  if (!a) throw new Error("That account is no longer available. Pick another.");
  return { source: a.type === "gcash" || a.type === "bank" ? a.type : "owner", accountId: a.id, accountName: a.name };
}
export const paidFromName = (p: { source?: PaySource | null; accountName?: string | null }) => p.accountName ?? (p.source ? PAY_SOURCES[p.source] : "");

// ---- the whole ledger (admins) ----
export function useLedgerData() {
  const tenant = useLive((s) => s.tenant), accounts = useLedgerAccounts(), shift = useLive((s) => s.shift), sum = useShiftSummary();
  const op = useLiveDoc<LedgerOpenings>(tenant && !DEMO ? ref(tenant, "ledgerOpenings", "main") : null, [tenant]);
  const openings = DEMO ? demo.openings : op.data, start = openings?.start ?? "", t0 = start ? new Date(`${start}T00:00:00+08:00`) : null, on = !!tenant && !!t0 && !DEMO;
  const shifts = useLiveQuery<Omit<LShift, "id">>(on ? query(col(tenant!, "shifts"), where("closedAt", ">=", t0)) : null, [tenant, start]);
  const pays = useLiveQuery<Omit<LPayment, "id">>(on ? query(col(tenant!, "expensePayments"), where("dateKey", ">=", start.replaceAll("-", ""))) : null, [tenant, start]);
  const rs = useLiveQuery<Omit<LRestock, "id">>(on ? query(col(tenant!, "restocks"), where("payment.paidAt", ">=", t0)) : null, [tenant, start]);
  const voids = useLiveQuery<Omit<LVoid, "id">>(on ? query(col(tenant!, "orders"), where("voidedAt", ">=", t0)) : null, [tenant, start]);
  const ents = useLiveQuery<Omit<LedgerEntry, "id">>(on ? query(col(tenant!, "ledgerEntries"), where("dateKey", ">=", start.replaceAll("-", ""))) : null, [tenant, start]);
  const error = shifts.error ?? pays.error ?? rs.error ?? voids.error ?? ents.error;
  const src = DEMO ? { shifts: demo.shifts, payments: demo.payments, restocks: demo.restocks, voids: demo.voids, entries: demo.entries } : { shifts: shifts.rows as LShift[], payments: pays.rows as LPayment[], restocks: rs.rows as LRestock[], voids: voids.rows as LVoid[], entries: ents.rows as LedgerEntry[] };
  const openShift: LShift | null = shift && sum ? { id: shift.id, openedAt: shift.openedAt, openingCash: shift.openingCash, openedByName: shift.openedByName ?? null, openingNote: (shift as Shift & { openingNote?: string }).openingNote ?? null, totals: sum.totals } : null;
  const cardAccount = useLive((s) => s.settings.cardAccountId ?? null);
  const data = useMemo(() => (openings ? buildLedger({ openings, accounts, openShift, ...src, cardAccount, now: Date.now() }) : null),
    [openings, accounts, shifts.rows, pays.rows, rs.rows, voids.rows, ents.rows, shift, cardAccount, JSON.stringify(sum?.totals ?? null)]); // eslint-disable-line react-hooks/exhaustive-deps
  return { accounts, openings, data, error, loading: !DEMO && (op.loading || (on && (shifts.loading || pays.loading || rs.loading || voids.loading || ents.loading))) };
}
export const demo: { openings: LedgerOpenings | null; shifts: LShift[]; payments: LPayment[]; restocks: LRestock[]; voids: LVoid[]; entries: LedgerEntry[] } = { openings: null, shifts: [], payments: [], restocks: [], voids: [], entries: [] };

// ---- writes ----
export async function setUpLedger(start: string, rows: { id: string; name: string; type: LedgerAccount["type"]; details: string; amount: number }[]) {
  const t = T(), b = writeBatch(db);
  rows.forEach((r, i) => b.set(ref(t, "ledgerAccounts", r.id), { name: r.name.trim(), type: r.type, details: r.details.trim() || null, active: true, sort: i, createdBy: me(), createdAt: serverTimestamp() }));
  b.set(ref(t, "ledgerOpenings", "main"), { start, balances: Object.fromEntries(rows.map((r) => [r.id, { amount: r.amount, date: start }])), updatedAt: serverTimestamp(), updatedBy: me() });
  audit(b, `ledger started ${start}: ${rows.map((r) => `${r.name} ${peso(r.amount)}`).join(", ")}`, null, "money", "ledger", "setup");
  await b.commit();
}
export async function saveAccount(a: LedgerAccount | null, v: { name: string; type: LedgerAccount["type"]; details: string; amount: number; date: string; active: boolean }, sort: number) {
  if (!v.name.trim()) throw new Error("Enter an account name.");
  const t = T(), b = writeBatch(db), r = a ? ref(t, "ledgerAccounts", a.id) : doc(col(t, "ledgerAccounts"));
  b.set(r, { name: v.name.trim(), type: a?.type ?? v.type, details: v.details.trim() || null, active: v.active, ...(a ? {} : { sort, createdBy: me(), createdAt: serverTimestamp() }) }, { merge: true });
  if (!a) b.set(ref(t, "ledgerOpenings", "main"), { balances: { [r.id]: { amount: v.amount, date: v.date } } }, { merge: true });
  audit(b, a ? `ledger account edited: ${v.name}${v.active ? "" : " (hidden)"}` : `ledger account added: ${v.name}, ${ACCOUNT_TYPES[v.type][0]}, ${peso(v.amount)} as of ${v.date}`, null, "money", "ledger", r.id);
  await b.commit();
}
export interface NewEntry { kind: EntryKind; label: string; from: string | null; to: string | null; amount: number; fee?: number; ref?: string; note?: string; date: string; transit?: boolean }
/** Not awaited, like sales: offline it queues and syncs later. */
export function addEntry(e: NewEntry) {
  const b = writeBatch(db);
  entryInBatch(b, e);
  if (!DEMO) b.commit().catch((x: Error) => toast(`Ledger entry didn't save: ${x.message}`, "error"));
}
/** Adds a ledger entry (and its audit line) to a batch someone else commits. Returns the entry id. Demo keeps it in memory. */
export function entryInBatch(b: WriteBatch, e: NewEntry): string {
  if (!(e.amount > 0)) throw new Error("Enter an amount above ₱0.");
  if (e.from && e.from === e.to) throw new Error("Pick two different accounts.");
  if ((e.fee ?? 0) < 0) throw new Error("The fee can't be below ₱0.");
  if (!e.date || e.date > todayISO()) throw new Error("Pick today or an earlier date.");
  const drawer = e.from === "drawer" || e.to === "drawer", shift = useLive.getState().shift, r = doc(col(T(), "ledgerEntries"));
  const nm = (id: string | null) => useLedger.getState().accounts.find((a) => a.id === id)?.name ?? "";
  const d = { kind: e.kind, label: e.label, from: e.from, to: e.to, amount: e.amount, fee: e.fee ?? 0, ref: e.ref?.trim() || null, note: e.note?.trim() || null, date: e.date, dateKey: e.date.replaceAll("-", ""),
    status: e.transit ? "transit" : "active", drawer, shiftId: drawer && e.date === todayISO() ? shift?.id ?? null : null, by: me(), byName: meName() };
  if (DEMO) { demo.entries = [...demo.entries, { ...d, id: r.id, createdAt: Date.now() } as LedgerEntry]; useLedger.setState((s) => ({ accounts: [...s.accounts] })); return r.id; }
  b.set(r, { ...d, createdAt: serverTimestamp() });
  audit(b, `ledger ${e.label}: ${peso(e.amount)}${e.from ? ` from ${nm(e.from)}` : ""}${e.to ? ` to ${nm(e.to)}` : ""}${e.fee ? `, fee ${peso(e.fee)}` : ""}${e.transit ? " (in transit)" : ""}`, e.note?.trim() || null, "money", "ledger", r.id);
  return r.id;
}
/** Voids a ledger entry inside a batch someone else commits (no audit: the caller writes one for the whole change). */
export function voidEntryInBatch(b: WriteBatch, id: string, reason: string) {
  if (DEMO) { demo.entries = demo.entries.map((x) => (x.id === id ? { ...x, status: "void" } : x)); useLedger.setState((s) => ({ accounts: [...s.accounts] })); return; }
  b.update(ref(T(), "ledgerEntries", id), { status: "void", voidReason: reason, voidedBy: me(), voidedByName: meName(), voidedAt: serverTimestamp() });
}
/** An entry's current status: from the server, else this device's copy; null when unknown. */
export async function entryStatus(id: string): Promise<{ status?: string } | null> {
  if (DEMO) return demo.entries.find((x) => x.id === id) ?? null;
  const r = ref(T(), "ledgerEntries", id);
  const s = await getDoc(r).catch(() => getDocFromCache(r)).catch(() => null);
  return s?.exists() ? (s.data() as { status?: string }) : null;
}
export async function confirmEntry(e: LedgerEntry) {
  if (DEMO) { demo.entries = demo.entries.map((x) => (x.id === e.id ? { ...x, status: "active" } : x)); useLedger.setState((s) => ({ accounts: [...s.accounts] })); return; }
  const b = writeBatch(db); b.update(ref(T(), "ledgerEntries", e.id), { status: "active", confirmedBy: me(), confirmedByName: meName(), confirmedAt: serverTimestamp() });
  audit(b, `deposit confirmed: ${peso(e.amount)}`, null, "money", "ledger", e.id); await b.commit();
}
export async function voidEntry(e: LedgerEntry, reason: string) {
  if (DEMO) { demo.entries = demo.entries.map((x) => (x.id === e.id ? { ...x, status: "void" } : x)); useLedger.setState((s) => ({ accounts: [...s.accounts] })); return; }
  const b = writeBatch(db); b.update(ref(T(), "ledgerEntries", e.id), { status: "void", voidReason: reason, voidedBy: me(), voidedByName: meName(), voidedAt: serverTimestamp() });
  audit(b, `ledger entry voided: ${e.label} ${peso(e.amount)}`, reason, "money", "ledger", e.id); await b.commit();
}

/** Cash that should be in the drawer before a shift opens: the last count, less moves made since. Null when unknown. */
export async function lastDrawerCash(): Promise<number | null> {
  if (DEMO || !useLedger.getState().accounts.length) return null;
  try {
    const t = T(), last = (await getDocs(query(col(t, "shifts"), orderBy("closedAt", "desc"), limit(1)))).docs[0]?.data() as Shift | undefined, at = last?.closedAt?.toMillis();
    if (!last || at == null || last.countedCash == null) return null;
    const moves = (await getDocs(query(col(t, "ledgerEntries"), where("drawer", "==", true), where("shiftId", "==", null)))).docs.map((d) => d.data() as LedgerEntry & { createdAt?: { toMillis(): number } });
    return moves.filter((m) => m.status !== "void" && (m.createdAt?.toMillis?.() ?? 0) > at).reduce((s, m) => s + (m.to === "drawer" && m.status === "active" ? m.amount : 0) - (m.from === "drawer" ? m.amount + (m.fee ?? 0) : 0), last.countedCash);
  } catch { return null; }
}
