import { doc, getDoc, serverTimestamp, writeBatch } from "firebase/firestore";
import { dateKey, expStatus, peso, PAY_SOURCES, recDue, recPlan, recStart, todayISO, ymAdd, type PaySource } from "@pm/shared";
import { toast } from "@pm/ui";
import { auth, db } from "@/firebase/init";
import { col, ref, useLive } from "@/data/live";
import { resolveFrom, type PayFrom } from "@/data/ledger";
import { audit } from "@/data/writes";
import { flagStale } from "@/data/reports";

export interface Expense { id: string; date: string; dateKey: string; dueDate: string; dueKey: string; category: string; payee: string | null; description: string; amount: number; paid: number; status: "unpaid" | "partial" | "paid" | "void"; refNo: string | null; note: string | null; source: string; estimated?: boolean; payoutId?: string | null; recurringId?: string; month?: string; reimburseTo?: string | null }
export interface ExpPay { id: string; expenseId: string; amount: number; source: PaySource; accountId?: string | null; accountName?: string | null; refNo: string | null; date: string; status: "active" | "reversed"; paidByName?: string | null; reverseReason?: string }
export interface Recurring { id: string; payee: string; category: string; description: string | null; amount: number; dueDay: number; active: boolean; lastMonth: string | null; startMonth?: string | null }
const me = () => auth.currentUser?.uid ?? "demo";
const meName = () => useLive.getState().staffName || null;
const T = () => useLive.getState().tenant!;
const dk = (d: string) => d.replaceAll("-", "");

export async function saveExpense(e: Expense | null, v: { date: string; dueDate: string; category: string; payee: string; description: string; amount: number; refNo: string; note: string; reimburse?: boolean }) {
  const reimb = e ? !!e.reimburseTo : !!v.reimburse;
  if (reimb && !v.payee.trim()) throw new Error("Enter who paid.");
  if (!(v.amount > 0)) throw new Error("Enter an amount above ₱0.");
  if (e && v.amount < e.paid) throw new Error(`${peso(e.paid)} is already paid. The amount can't be lower than that.`);
  const paid = e?.paid ?? 0, b = writeBatch(db), r = e ? ref(T(), "expenses", e.id) : doc(col(T(), "expenses")), due = v.dueDate || v.date;
  const d = { date: v.date, dateKey: dk(v.date), dueDate: due, dueKey: dk(due), estimated: false, category: v.category, payee: v.payee.trim() || null, description: v.description.trim(), amount: v.amount, status: expStatus(v.amount, paid), refNo: v.refNo.trim() || null, note: v.note.trim() || null, ...(reimb ? { reimburseTo: v.payee.trim() } : {}), updatedAt: serverTimestamp() };
  flagStale(b, d.dateKey); if (e && e.dateKey !== d.dateKey) flagStale(b, e.dateKey);
  if (e) b.update(r, d); else b.set(r, { ...d, paid: 0, source: reimb ? "reimbursement" : "manual", payoutId: null, createdBy: me(), createdByName: meName(), createdAt: serverTimestamp() });
  audit(b, `${reimb ? "reimbursement" : "expense"} ${e ? "edited" : "added"}: ${v.category}, ${v.payee || v.description} ${peso(v.amount)}${e && e.amount !== v.amount ? ` (was ${peso(e.amount)})` : ""}`, null, "money", "expense", r.id);
  await b.commit();
  return { ...(d as object), id: r.id, paid, source: reimb ? "reimbursement" : "manual" } as Expense;
}
export async function payExpense(e: Expense, amt: number, from: PayFrom, refNo: string, date: string) {
  const { source: src, accountId, accountName } = resolveFrom(from);
  const bal = e.amount - e.paid, shift = useLive.getState().shift;
  if (!(amt > 0)) throw new Error("Enter the amount paid.");
  if (amt > bal) throw new Error(`That's more than the balance of ${peso(bal)}.`);
  if (src === "drawer" && !shift) throw new Error("No shift open. Open a shift in Sales Record first, or pick another source.");
  const paid = e.paid + amt, st = expStatus(e.amount, paid), b = writeBatch(db);
  b.set(doc(col(T(), "expensePayments")), { expenseId: e.id, payoutId: e.payoutId ?? null, amount: amt, source: src, accountId, accountName, label: e.reimburseTo ? `${e.description}, to ${e.reimburseTo}` : e.source === "payroll" ? `Payroll, ${e.description.replace(/^Pay /, "")}` : `${e.payee || e.category}, ${e.description}`, category: e.category, reimburseTo: e.reimburseTo ?? null, refNo: src === "gcash" || src === "bank" ? refNo.trim() || null : null, date, dateKey: dk(date), shiftId: src === "drawer" ? shift!.id : null, status: "active", paidBy: me(), paidByName: meName(), createdAt: serverTimestamp() });
  b.update(ref(T(), "expenses", e.id), { paid, status: st, updatedAt: serverTimestamp() });
  if (e.payoutId && e.source === "coach_payout") b.set(ref(T(), "coachEarnings", e.payoutId), { paid, updatedAt: serverTimestamp() }, { merge: true }); // the coach sees what was paid
  // Payroll amounts stay out of the audit log (admins can read it; pay is confidential).
  audit(b, e.source === "payroll" ? `payroll payment from ${accountName ?? PAY_SOURCES[src]} (${st === "paid" ? "fully paid" : "part paid"})` : `expense payment ${peso(amt)} from ${accountName ?? PAY_SOURCES[src]}: ${e.payee || e.category} (${st === "paid" ? "fully paid" : `${peso(e.amount - paid)} left`})`, null, "money", "expense", e.id);
  await b.commit();
}
export async function reversePay(e: Expense, p: ExpPay, reason: string) {
  const paid = Math.max(0, e.paid - p.amount), st = paid <= 0 ? "unpaid" : "partial", b = writeBatch(db);
  b.update(ref(T(), "expensePayments", p.id), { status: "reversed", reversedAt: serverTimestamp(), reversedBy: me(), reverseReason: reason });
  b.update(ref(T(), "expenses", e.id), { paid, status: st, updatedAt: serverTimestamp() });
  if (e.payoutId && e.source === "coach_payout") b.set(ref(T(), "coachEarnings", e.payoutId), { paid, updatedAt: serverTimestamp() }, { merge: true });
  audit(b, e.source === "payroll" ? "payroll payment reversed" : `expense payment reversed ${peso(p.amount)}: ${e.payee || e.category}`, reason, "money", "expense", e.id);
  await b.commit();
}
export async function saveRecurring(r: Recurring | null, v: { payee: string; category: string; description: string; amount: number; dueDay: number; active: boolean }) {
  if (!(v.amount > 0)) throw new Error("Enter an amount above ₱0.");
  if (!(v.dueDay >= 1 && v.dueDay <= 31)) throw new Error("Due day must be 1 to 31.");
  const x = r ? ref(T(), "recurringExpenses", r.id) : doc(col(T(), "recurringExpenses")), b = writeBatch(db);
  const d = { payee: v.payee.trim(), category: v.category, description: v.description.trim() || null, amount: v.amount, dueDay: v.dueDay, active: v.active, updatedAt: serverTimestamp(), ...(!r || (!r.lastMonth && r.dueDay !== v.dueDay) ? { startMonth: recStart(v.dueDay, todayISO()) } : {}) };
  if (r) b.update(x, d); else b.set(x, { ...d, lastMonth: null, createdBy: me(), createdByName: meName(), createdAt: serverTimestamp() });
  audit(b, `${r ? "recurring bill edited" : "recurring bill added"}: ${v.payee} ${peso(v.amount)}, every month on day ${v.dueDay}${v.active ? "" : " (paused)"}`, null, "money", "recurring", x.id);
  await b.commit();
}
export async function deleteRecurring(r: Recurring) {
  const b = writeBatch(db); b.delete(ref(T(), "recurringExpenses", r.id)); audit(b, `recurring bill deleted: ${r.payee}`, null, "money", "recurring", r.id); await b.commit();
}
export const monthLabel = (ym: string) => new Date(`${ym}-01T00:00`).toLocaleDateString("en-PH", { month: "long", year: "numeric" });
const recBill = (r: Recurring, month: string, due: string, amount: number, estimated: boolean) => ({ date: due, dateKey: dk(due), dueDate: due, dueKey: dk(due), category: r.category, payee: r.payee, description: `${r.description || r.payee}, ${monthLabel(month)}`, amount, paid: 0, status: "unpaid" as const, source: "recurring", recurringId: r.id, month, estimated, payoutId: null, refNo: null, note: null });
/** The next month whose bill hasn't been added yet. */
export const recNext = (r: Recurring) => (r.lastMonth ? ymAdd(r.lastMonth, 1) : r.startMonth || todayISO().slice(0, 7));
/** Adds the next month's bill before its usual time, so it can be paid early. Same fixed id as the automatic one, so it is never added twice. */
export async function addRecBill(r: Recurring, month: string, amount: number): Promise<Expense> {
  if (!(amount > 0)) throw new Error("Enter an amount above ₱0.");
  const x = ref(T(), "expenses", `rec_${r.id}_${month.replace("-", "")}`), b = writeBatch(db), was = await getDoc(x);
  if (was.exists() && was.data().status === "void") throw new Error(`${monthLabel(month)} was voided. Edit the recurring bill or add an expense instead.`);
  const bill = recBill(r, month, recDue(r.dueDay, month), amount, false);
  if (!was.exists()) {
    b.set(x, { ...bill, createdBy: me(), createdByName: meName(), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    audit(b, `recurring bill added early: ${r.payee} ${monthLabel(month)}, ${peso(amount)}`, null, "money", "expense", x.id);
  }
  b.update(ref(T(), "recurringExpenses", r.id), { lastMonth: month });
  await b.commit();
  return was.exists() ? { ...(was.data() as Omit<Expense, "id">), id: x.id } : { ...bill, id: x.id };
}
let running = false;
/** Adds this month's recurring bills as unpaid estimates (V1 recRun). Doc ids are fixed, so two devices never double-add. */
export async function runRecurring(list: Recurring[]) {
  if (running) return; running = true;
  const lead = Math.max(1, Number(useLive.getState().settings.expDueDays) || 5), t = todayISO();
  try {
    for (const r of list.filter((x) => x.active !== false)) {
      for (const { month, due } of recPlan(r, t, lead)) {
        const x = ref(T(), "expenses", `rec_${r.id}_${month.replace("-", "")}`), b = writeBatch(db);
        if (!(await getDoc(x)).exists()) {
          const label = monthLabel(month);
          b.set(x, { ...recBill(r, month, due, r.amount, true), createdBy: me(), createdByName: "Recurring bill", createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
          audit(b, `recurring bill added: ${r.payee} ${label}, ${peso(r.amount)} (estimate), due ${due}`, null, "money", "expense", x.id);
        }
        b.update(ref(T(), "recurringExpenses", r.id), { lastMonth: month }); await b.commit();
      }
    }
  } catch (e) { toast(`Recurring bills: ${(e as Error).message}`, "error"); }
  running = false;
}
export const todayKey = () => dateKey();
