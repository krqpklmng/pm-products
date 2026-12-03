import { useCallback, useEffect, useState } from "react";
import { doc, type DocumentSnapshot, getDoc, getDocs, limit, orderBy, query, serverTimestamp, where, writeBatch } from "firebase/firestore";
import { PAY_DEFAULTS, peso, type Adjustment, type EntryEdit, type PayRate, type PaySettings, type RunLine, type TimeEntry } from "@pm/shared";
import { db } from "@/firebase/init";
import { useSession } from "@/stores/session";
import { col, ref, useLive } from "./live";
import { useLiveDoc, useLiveQuery } from "./useQuery";
import { audit } from "./writes";
import { flagStale } from "./reports";
import { entriesFromRoster, finalizeWrites, withDefaultHolidays } from "./payrollPure";

export interface PayrollRun { id: string; periodStart: string; periodEnd: string; status: "draft" | "final" | "void"; lines: RunLine[]; adjustments?: Record<string, Adjustment[]>; total: number; finalizedByName?: string | null }

const MAX_BATCH = 450;
const dk = (d: string) => d.replaceAll("-", "");
const range = (t: string, start: string, end: string) => query(col(t, "timeEntries"), where("date", ">=", start), where("date", "<=", end));

/** payroll/settings merged over the defaults; with no saved holidays, the built-in PH list. */
export function usePaySettings(): { settings: PaySettings; loading: boolean } {
  const t = useLive((s) => s.tenant);
  const { data, loading } = useLiveDoc<Partial<PaySettings>>(t ? ref(t, "payroll", "settings") : null, [t]);
  const settings: PaySettings = {
    ...PAY_DEFAULTS, ...data,
    mult: { ...PAY_DEFAULTS.mult, ...data?.mult },
    ...withDefaultHolidays({ holidays: data?.holidays ?? {}, holidayNames: data?.holidayNames ?? {} }),
  };
  return { settings, loading };
}

export function usePayRates(): { rates: PayRate[]; loading: boolean } {
  const t = useLive((s) => s.tenant);
  const q = useLiveQuery<Omit<PayRate, "personId">>(t ? col(t, "payRates") : null, [t]);
  return { rates: q.rows.map(({ id, ...r }) => ({ ...r, personId: id })), loading: q.loading };
}

/** One-shot read (free-plan budget): re-run with reload() after a write. */
function useOnce<T>(load: ((t: string) => Promise<T>) | null, deps: unknown[]): { data: T | null; loading: boolean; error: boolean; reload(): void } {
  const t = useLive((s) => s.tenant);
  const [n, setN] = useState(0), [s, setS] = useState<{ key: string; data: T | null; loading: boolean; error: boolean }>({ key: "", data: null, loading: true, error: false });
  const key = JSON.stringify([t, ...deps]);
  useEffect(() => {
    if (!t || !load) return setS({ key, data: null, loading: false, error: false });
    let live = true;
    load(t).then((data) => live && setS({ key, data, loading: false, error: false }),
      // keep the last good data for the same key; only a key change clears it
      () => live && setS((p) => ({ key, data: p.key === key ? p.data : null, loading: false, error: true })));
    return () => { live = false; };
  }, [t, n, key]); // eslint-disable-line react-hooks/exhaustive-deps
  // Never hand back another period's (or tenant's) data while the new key loads.
  const cur = s.key === key;
  return { data: cur ? s.data : null, loading: cur ? s.loading : true, error: cur && s.error, reload: useCallback(() => setN((x) => x + 1), []) };
}

export function usePeriodEntries(start: string, end: string): { rows: TimeEntry[]; loading: boolean; error: boolean; reload(): void } {
  const q = useOnce(async (t) => (await getDocs(range(t, start, end))).docs.map((d) => ({ ...(d.data() as Omit<TimeEntry, "id">), id: d.id })), [start, end]);
  return { rows: q.data ?? [], loading: q.loading, error: q.error, reload: q.reload };
}

export function usePeriodRun(start: string): { run: PayrollRun | null; loading: boolean; error: boolean; reload(): void } {
  const q = useOnce(async (t) => {
    const d = (await getDocs(query(col(t, "payrollRuns"), where("periodStart", "==", start)))).docs.find((x) => x.data().status !== "void");
    return d ? ({ ...(d.data() as Omit<PayrollRun, "id">), id: d.id } as PayrollRun) : null;
  }, [start]);
  return { run: q.data, loading: q.loading, error: q.error, reload: q.reload };
}

/** Past runs, newest first (voided ones left out). One-shot. */
export function usePastRuns(): { rows: PayrollRun[]; loading: boolean; reload(): void } {
  const q = useOnce(async (t) => (await getDocs(query(col(t, "payrollRuns"), orderBy("periodStart", "desc"), limit(36)))).docs
    .map((d) => ({ ...(d.data() as Omit<PayrollRun, "id">), id: d.id })).filter((r) => r.status !== "void"), []);
  return { rows: q.data ?? [], loading: q.loading, reload: q.reload };
}

export interface RunExpense { amount: number; paid: number }
/** Paid state of a final run's expenses, by expense id. Empty when expenses can't be read. One-shot. */
export function useRunExpenses(run: PayrollRun | null): Record<string, RunExpense> {
  const ids = run?.status === "final" ? run.lines.map((l) => l.expenseId).filter((x): x is string => !!x) : [];
  const q = useOnce(ids.length ? async (t) => {
    const docs = await Promise.all(ids.map((id) => getDoc(ref(t, "expenses", id))));
    return Object.fromEntries(docs.filter((d) => d.exists()).map((d) => [d.id, { amount: d.data()!.amount as number, paid: (d.data()!.paid as number) ?? 0 }]));
  } : null, [run?.id, run?.status]);
  return q.data ?? {};
}

export async function savePaySettings(t: string, s: PaySettings): Promise<void> {
  const b = writeBatch(db);
  b.set(ref(t, "payroll", "settings"), { ...s, updatedAt: serverTimestamp() });
  audit(b, "payroll settings saved", null, "money", "payrollSettings", "settings");
  await b.commit();
}

export async function savePayRate(t: string, r: PayRate): Promise<void> {
  const b = writeBatch(db), { personId, ...rest } = r;
  b.set(ref(t, "payRates", personId), { ...rest, updatedAt: serverTimestamp() });
  audit(b, `pay rate saved: ${r.personName}`, null, "money", "payRate", personId);
  await b.commit();
}

export async function removePayRate(t: string, personId: string): Promise<void> {
  const b = writeBatch(db);
  b.update(ref(t, "payRates", personId), { active: false, updatedAt: serverTimestamp() });
  audit(b, "pay rate removed", null, "money", "payRate", personId);
  await b.commit();
}

/** New entry, or an edit: the previous times are kept in `edited` and the audit line carries the reason. */
export async function saveEntry(t: string, e: Omit<TimeEntry, "id"> & { id?: string }, reason: string | null, by: string): Promise<void> {
  const b = writeBatch(db), { id, ...data } = e;
  if (!id) {
    const r = doc(col(t, "timeEntries"));
    b.set(r, { ...data, runId: null, edited: null, createdBy: by, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    audit(b, `hours added: ${e.personName}, ${e.date}`, null, "money", "timeEntry", r.id);
  } else {
    const old = (await getDoc(ref(t, "timeEntries", id))).data() as TimeEntry | undefined;
    if (!old) throw new Error("That entry no longer exists.");
    if (old.runId) throw new Error("This entry is already in a payroll run.");
    const edit: EntryEdit = { from: old.from, to: old.to, breakMin: old.breakMin, by, at: Date.now(), reason: reason ?? "" };
    b.update(ref(t, "timeEntries", id), { ...data, runId: null, edited: [...(old.edited ?? []), edit], updatedAt: serverTimestamp() });
    audit(b, `hours edited: ${e.personName}, ${e.date}`, reason, "money", "timeEntry", id);
  }
  await b.commit();
}

export async function deleteEntry(t: string, e: TimeEntry, by: string): Promise<void> {
  if (e.runId) throw new Error("This entry is already in a payroll run.");
  const b = writeBatch(db);
  b.delete(ref(t, "timeEntries", e.id));
  audit(b, `hours deleted: ${e.personName}, ${e.date} (by ${by})`, null, "money", "timeEntry", e.id);
  await b.commit();
}

/** Copies the period's schedule into time entries (skips people not on payroll and shifts already copied). Returns how many were created. */
export async function copyFromSchedule(t: string, start: string, end: string, onPayroll: Set<string>, by: string, coachLogin?: Map<string, string>): Promise<number> {
  const [shifts, have] = await Promise.all([
    getDocs(query(col(t, "roster"), where("date", ">=", start), where("date", "<=", end))),
    getDocs(range(t, start, end)),
  ]);
  const made = entriesFromRoster(
    shifts.docs.map((d) => ({ ...(d.data() as object), id: d.id }) as Parameters<typeof entriesFromRoster>[0][number]),
    have.docs.map((d) => ({ ...(d.data() as Omit<TimeEntry, "id">), id: d.id })), onPayroll, by, coachLogin);
  if (!made.length) return 0;
  if (made.length > MAX_BATCH) throw new Error(`Too many shifts to copy at once (max ${MAX_BATCH}). Copy a shorter period.`);
  const b = writeBatch(db);
  for (const m of made) b.set(doc(col(t, "timeEntries")), { ...m, createdBy: by, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  audit(b, `${made.length} shifts copied to hours, ${start} to ${end}`, null, "money", "timeEntry", start);
  await b.commit();
  return made.length;
}

async function runsFor(t: string, start: string) {
  return (await getDocs(query(col(t, "payrollRuns"), where("periodStart", "==", start)))).docs.filter((d) => d.data().status !== "void");
}

export async function saveDraftAdjustments(t: string, start: string, end: string, adj: Record<string, Adjustment[]>): Promise<void> {
  const open = await runsFor(t, start);
  if (open.some((d) => d.data().status === "final")) throw new Error("This period is already finalized.");
  const b = writeBatch(db);
  // Whole map is written so removed people disappear (set+merge would keep old keys).
  if (open[0]) b.update(open[0].ref, { adjustments: adj, updatedAt: serverTimestamp() });
  else b.set(doc(col(t, "payrollRuns")), { periodStart: start, periodEnd: end, status: "draft", adjustments: adj, updatedAt: serverTimestamp(), lines: [], total: 0, createdBy: useSession.getState().user?.uid ?? null, createdAt: serverTimestamp() });
  await b.commit();
}

/** Locks the period's entries and freezes the run in one batch; optionally creates one unpaid expense per person. */
export async function finalizeRun(t: string, start: string, end: string, lines: RunLine[], entries: TimeEntry[], withExpenses: boolean, by: string): Promise<void> {
  const open = await runsFor(t, start);
  if (open.some((d) => d.data().status === "final")) throw new Error("This period is already finalized.");
  const runRef = open[0]?.ref ?? doc(col(t, "payrollRuns"));
  const w = finalizeWrites({ id: runRef.id, periodStart: start, periodEnd: end }, lines, entries, withExpenses);
  if (w.entryIds.length + w.expenses.length + 4 > MAX_BATCH) throw new Error("This period is too big to finalize at once. Use a shorter period.");
  const b = writeBatch(db), staffName = useLive.getState().staffName || null, key = dk(end);
  const ids = new Map<string, string>(), byPerson = new Map(w.expenses.map((x) => [x.personId, x]));
  for (const x of w.expenses) {
    const er = doc(col(t, "expenses")); ids.set(x.personId, er.id);
    b.set(er, { date: end, dateKey: key, dueDate: end, dueKey: key, category: "Payroll", payee: x.payee, description: `Pay ${start} to ${end}`, amount: x.amount, paid: 0, status: "unpaid", source: "payroll", runId: runRef.id, personId: x.personId, refNo: null, note: null, createdBy: by, createdByName: staffName, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  }
  const final = lines.map((l) => ({ ...l, expenseId: ids.get(l.personId) ?? null }));
  const total = final.reduce((a, l) => a + l.net, 0);
  b.set(runRef, { periodStart: start, periodEnd: end, status: "final", lines: final, total, finalizedBy: by, finalizedByName: staffName, finalizedAt: serverTimestamp(), updatedAt: serverTimestamp(), ...(open[0] ? {} : { createdBy: by, createdAt: serverTimestamp() }) }, { merge: true });
  for (const id of w.entryIds) b.update(ref(t, "timeEntries", id), { runId: runRef.id, updatedAt: serverTimestamp() });
  if (byPerson.size) flagStale(b, key);
  audit(b, `payroll finalized: ${start} to ${end}, ${final.length} people`, null, "money", "payrollRun", runRef.id);
  await b.commit();
}

const NEEDS_EXPENSES = "Voiding needs Expenses access. Ask an admin.";
const denied = (e: unknown) => (e as { code?: string }).code === "permission-denied";

/** Voids a final run: unlocks its entries and voids its expenses in one batch. Refuses once any pay is paid out. */
export async function voidRun(t: string, run: PayrollRun, reason: string): Promise<void> {
  const ents = await getDocs(query(col(t, "timeEntries"), where("runId", "==", run.id)));
  // expenses are read by id from the run's lines, so a run without expenses never touches the expenses collection
  const ids = run.lines.map((l) => l.expenseId).filter((x): x is string => !!x);
  let live: DocumentSnapshot[];
  try { live = (await Promise.all(ids.map((id) => getDoc(ref(t, "expenses", id))))).filter((d) => d.exists() && d.data()!.status !== "void"); }
  catch (e) { throw denied(e) ? new Error(NEEDS_EXPENSES) : e; }
  if (live.some((d) => ((d.data()!.paid as number) ?? 0) > 0)) throw new Error("Some pay is already paid out. Fix it with an adjustment next period.");
  if (ents.size + live.length + 4 > MAX_BATCH) throw new Error("This run is too big to void at once. Ask for help.");
  const b = writeBatch(db);
  b.update(ref(t, "payrollRuns", run.id), { status: "void", voidReason: reason, voidedAt: serverTimestamp(), updatedAt: serverTimestamp() });
  for (const d of ents.docs) b.update(d.ref, { runId: null, updatedAt: serverTimestamp() });
  for (const d of live) {
    b.update(d.ref, { status: "void", voidReason: reason, voidedAt: serverTimestamp(), updatedAt: serverTimestamp() });
    flagStale(b, d.data()!.dateKey as string);
  }
  audit(b, `payroll voided: ${run.periodStart} to ${run.periodEnd}`, reason, "money", "payrollRun", run.id);
  try { await b.commit(); }
  catch (e) { throw live.length && denied(e) ? new Error(NEEDS_EXPENSES) : e; }
}
