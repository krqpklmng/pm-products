import { arrayUnion, deleteField, doc, getDoc, getDocs, increment, query, serverTimestamp, where, writeBatch, type WriteBatch } from "firebase/firestore";
import { dateKey, findAccountFor, opKey, peso, todayISO, voucherWarning, type Account, type CartLine, type ClubSession, type PayMethod, type QEvent, type RcPlayer, type Voucher } from "@pm/shared";
import { toast } from "@pm/ui";
import { auth, db } from "@/firebase/init";
import { col, ref, useLive, type Order } from "./live";
import { nCourts } from "./bookings";
import { audit, commitSale, dropSlot, voidOrder } from "./writes";
import { useOP, type PaidDoc } from "./openplay";

const me = () => auth.currentUser?.uid ?? "demo";
const meName = () => useLive.getState().staffName || auth.currentUser?.email?.split("@")[0] || "";
const T = () => { const t = useLive.getState().tenant; if (!t) throw new Error("Not signed in to a venue."); return t; };
const send = (b: WriteBatch, what: string) => { b.commit().catch((e: Error) => toast(`${what} didn't save: ${e.message}`, "error")); };
export function qLog(b: WriteBatch, text: string) {
  b.set(doc(col(T(), "queueLogs")), { dateKey: dateKey(), sessionId: useOP.getState().active?.id ?? null, text, by: me(), byName: meName(), createdAt: serverTimestamp() });
}

/** Links the player to an account, creating one for unknown players (V1 opAcct). Commits on its own. */
export function ensureAccount(pl: RcPlayer, acct: Account | null): Account {
  const t = T(), b = writeBatch(db);
  let a = acct;
  if (!a) {
    const r = doc(col(t, "customers")), lim = (useLive.getState().settings.defaultCreditLimit as number | undefined) ?? 200000;
    a = { id: r.id, name: pl.name, reclubName: pl.name, reclubHandle: pl.handle ?? null, balance: 0, creditLimit: lim, active: true, avatar: pl.guest ? null : pl.avatar ?? null };
    const { id: _id, ...rest } = a;
    b.set(r, { ...rest, nickname: null, phone: null, email: null, duprId: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    useLive.setState((s) => ({ customers: [...s.customers, a!] }));
  } else {
    const u: Partial<Account> = {};
    if (!a.reclubName || (pl.handle && !a.reclubHandle)) Object.assign(u, { reclubName: a.reclubName || pl.name, reclubHandle: a.reclubHandle || pl.handle || null });
    // A +1 guest's Reclub photo is their inviter's: never keep it on the guest's account.
    if (pl.guest) { if (a.avatar && !a.reclubHandle) u.avatar = null; }
    else if (pl.avatar && a.avatar !== pl.avatar) u.avatar = pl.avatar;
    if (!Object.keys(u).length) return a;
    b.update(ref(t, "customers", a.id), { ...u, updatedAt: serverTimestamp() });
    a = { ...a, ...u };
  }
  send(b, "Account");
  return a;
}

export interface VoucherCheck { code: string; voucher: Voucher | null; uses: number; warn: string | null }
export async function voucherInfo(code: string): Promise<VoucherCheck> {
  const t = T();
  try {
    const [v, u] = await Promise.all([getDoc(ref(t, "vouchers", code)), getDocs(query(col(t, "voucherUses"), where("code", "==", code)))]);
    const voucher = v.exists() ? (v.data() as Voucher) : null;
    return { code, voucher, uses: u.size, warn: voucherWarning(voucher, u.size, todayISO()) };
  } catch { return { code, voucher: null, uses: 0, warn: "Couldn't check this code (offline?)." }; }
}

export interface OpPay {
  player: RcPlayer; session: ClubSession; label: string; account: Account; method: PayMethod; received: number; referenceNo: string | null;
  price: number; fee: number | null; srp: number | null; memberId: string | null; voucher: VoucherCheck | null; key: string; creditUsed?: number;
}
/** Records an Open Play payment exactly like V1: one order line + openPlayPaid slot (+ voucher use) in one batch. */
export function payOpenPlay(p: OpPay) {
  const { products, groups } = useLive.getState();
  const prod = products.find((x) => x.name.trim().toLowerCase() === "open play");
  if (!prod) throw new Error('Create a product named "Open Play" in Settings > Menu first.');
  const opts = (prod.modifierGroupIds ?? []).flatMap((gid) => { const g = groups.find((x) => x.id === gid); return g ? g.options.map((o) => ({ g, o })) : []; });
  const tier = p.label.toLowerCase(), opt = opts.find((x) => x.o.name.trim().toLowerCase() === tier);
  const host = p.player.sec === "host", free = p.method === "voucher", vk = free ? p.voucher?.code ?? null : null;
  const day = new Date().toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
  const note = `${p.player.name}${p.player.handle ? ` (@${p.player.handle})` : ""}${host ? " · Host" : ""} · ${day} · ${p.session.title}${free ? (vk ? ` · Voucher ${vk}` : " · Free pass") : ""}`;
  const line: CartLine = {
    lineId: crypto.randomUUID().slice(0, 8), productId: prod.id, name: prod.name, categoryId: prod.categoryId, qty: 1, track: !!prod.trackStock, note,
    unitPrice: p.srp != null ? p.price : p.fee ?? prod.price, ...(p.srp != null ? { srp: p.srp, memberId: p.memberId ?? undefined } : {}),
    modifiers: opt ? [{ groupId: opt.g.id, optionId: opt.o.id, name: opt.o.name, priceDelta: p.fee != null ? 0 : opt.o.priceDelta, forProduct: prod.id }] : [],
  } as CartLine;
  const op = { key: p.key, cid: p.account.id, session: p.session.code, label: p.session.title, handle: p.player.handle ?? null, name: p.player.name, guest: !!p.player.guest,
    avatar: p.player.avatar ?? null, sec: p.player.sec ?? null, ...(free ? { voucher: vk } : {}) };
  return commitSale({
    items: [line], discount: free ? { type: "percent", value: 100, reason: vk ? `Voucher ${vk}` : "Free pass" } : null, method: p.method,
    received: p.received, referenceNo: p.referenceNo, creditUsed: p.creditUsed, customerName: p.account.name, account: p.account, openPlay: op,
    extra: free ? (b, orderId, orderNo) => {
      b.set(doc(col(T(), "voucherUses")), { code: vk, known: !!p.voucher?.voucher, warning: p.voucher?.warn ?? null, player: p.player.name, cid: p.account.id, session: p.session.title, value: p.price, orderId, orderNo, dateKey: dateKey(), by: me(), byName: meName() || null, createdAt: serverTimestamp() });
      const v = p.voucher?.voucher;
      if (vk && v) { const n = (v.uses ?? 0) + 1; b.update(ref(T(), "vouchers", vk), { uses: increment(1), ...(n >= (v.maxUses ?? 1) && v.status !== "void" ? { status: "used" } : {}), lastUsedAt: serverTimestamp(), lastUsedBy: p.player.name, lastOrderNo: orderNo }); }
    } : undefined,
  });
}

/** Settle-later slot: records the payment on its order (V1 opSettle). */
export async function settleSlot(pd: PaidDoc, method: "cash" | "gcash_maya", referenceNo: string | null) {
  const t = T(), shift = useLive.getState().shift;
  if (!shift) throw new Error("Open a shift first.");
  if (!pd.orderId) throw new Error("The order for this player can't be found.");
  const o = await getDoc(ref(t, "orders", pd.orderId));
  if (!o.exists()) throw new Error("The order for this player can't be found.");
  const x = o.data() as { status: string; balanceDue?: number; customerId?: string | null };
  const b = writeBatch(db);
  if (x.status !== "charged" || !(x.balanceDue! > 0)) { b.update(ref(t, "openPlayPaid", pd.key), { settled: true }); send(b, "Slot"); return "already"; }
  const amt = x.balanceDue!;
  b.set(doc(col(t, "settlements")), { customerId: x.customerId ?? null, allocations: [{ orderId: o.id, amount: amt }], amount: amt, method, referenceNo: method === "gcash_maya" ? referenceNo : null,
    receivedBy: me(), shiftId: shift.id, status: "active", reversedAt: null, reversedBy: null, reverseReason: null, reversalShiftId: null, createdAt: serverTimestamp() });
  b.update(ref(t, "orders", o.id), { amountPaid: increment(amt), balanceDue: 0, status: "paid", paidAt: serverTimestamp() });
  if (x.customerId) b.update(ref(t, "customers", x.customerId), { balance: increment(-amt), updatedAt: serverTimestamp() });
  b.update(ref(t, "openPlayPaid", pd.key), { settled: true, payMethod: method, payRef: referenceNo, settledAt: serverTimestamp(), settledBy: me() });
  send(b, "Payment");
  return "paid";
}

export type SlotOrder = Order & { orderNo: string; amountPaid?: number; balanceDue?: number; customerId?: string | null; openPlay?: Record<string, unknown> };
/** The order behind a slot, or null when it no longer exists. */
export async function slotOrder(pd: PaidDoc): Promise<SlotOrder | null> {
  if (!pd.orderId) return null;
  const x = await getDoc(ref(T(), "orders", pd.orderId));
  return x.exists() ? ({ id: x.id, ...x.data() } as SlotOrder) : null;
}
/** Re-checks the slot and its order right before money moves. */
async function freshSlot(pd: PaidDoc) {
  const o = await slotOrder(pd), cur = useOP.getState().paid[pd.key];
  if (!cur) throw new Error("This slot was already cancelled or transferred.");
  if (cur.checkedIn) throw new Error("Undo the check-in first.");
  if (o?.status === "charged" && (o.amountPaid ?? 0) > 0) throw new Error("Part of this order is already paid. Reverse that payment in the account first.");
  return { o, cur };
}

/** Cancels a slot (V1 opCancel): unpaid → order voided, no PIN. Paid → kept as account credit. Free → slot only. */
export async function cancelSlot(pd: PaidDoc): Promise<string> {
  const { o, cur } = await freshSlot(pd), t = T(), what = `Open Play slot cancelled: ${cur.name} · ${cur.label ?? ""}`;
  if (o?.status === "charged") {
    voidOrder(o, "Open Play slot cancelled", { key: cur.key, summary: `${what} · order ${o.orderNo} (${peso(o.total)} unpaid, voided)` });
    return `${cur.name}'s slot cancelled`;
  }
  const b = writeBatch(db);
  dropSlot(b, cur.key);
  if (!o || o.status === "void") { send(b, "Slot"); return `${cur.name} removed from the list`; }
  const amt = Math.max(0, o.total), cid = cur.cid || o.customerId || null;
  if (amt && !cid) throw new Error("This order has no account to keep the credit on.");
  if (amt) b.update(ref(t, "customers", cid!), { credit: increment(amt), updatedAt: serverTimestamp() });
  b.update(ref(t, "orders", o.id), { slotCancelled: { as: amt ? "credit" : "none", amount: amt, cid, at: serverTimestamp(), by: me(), byName: meName() || null }, "openPlay.cancelled": true });
  audit(b, `${what} · order ${o.orderNo}${amt ? ` · ${peso(amt)} kept as credit` : ""}`, null, "money", "order", o.id);
  send(b, "Slot cancellation");
  return amt ? `${cur.name}'s slot cancelled, ${peso(amt)} kept as credit` : `${cur.name}'s slot cancelled`;
}

/** Gives a slot, with its order and any unpaid balance, to another player (V1 opTransferDo). `isNew` also lists them as added manually. */
export async function transferSlot(pd: PaidDoc, np: RcPlayer, isNew = false): Promise<void> {
  const { o, cur } = await freshSlot(pd), t = T();
  if (!o || o.status === "void") throw new Error("This slot has no active order to transfer.");
  const nk = opKey(dateKey(), cur.session, np);
  if (nk === cur.key || useOP.getState().paid[nk]) throw new Error(`${np.name} already has a slot.`);
  const a = ensureAccount(np, findAccountFor(useLive.getState().customers, np)), b = writeBatch(db);
  if (isNew) b.set(doc(col(t, "openPlayManual")), { dateKey: dateKey(), session: cur.session, name: np.name, accountId: np.acct ?? a.id, by: me(), createdAt: serverTimestamp() });
  const op = { ...(o.openPlay ?? {}), key: nk, cid: a.id, session: cur.session, label: cur.label ?? "", name: np.name, handle: np.handle ?? null, guest: !!np.guest, avatar: np.avatar ?? null, sec: np.sec ?? null,
    transferredFrom: { key: cur.key, name: cur.name, cid: cur.cid ?? null, handle: cur.handle ?? null } };
  const { checkedIn: _in, checkedOut: _out, checkedInAt: _ia, checkedOutAt: _oa, ...rest } = cur;
  dropSlot(b, cur.key);
  b.set(ref(t, "openPlayPaid", nk), { ...rest, ...op, checkedIn: false, checkedOut: false, checkedInAt: null, checkedInBy: null, checkedOutAt: null, checkedOutBy: null, transferredAt: serverTimestamp(), transferredBy: me() });
  const tag = (p: { name: string; handle?: string | null }) => p.name + (p.handle ? ` (@${p.handle})` : ""), from = tag(cur);
  const items = o.items.map((l) => (l.note?.startsWith(from) ? { ...l, note: `${tag(np)}${l.note.slice(from.length)} · Transferred from ${cur.name}` } : l));
  b.update(ref(t, "orders", o.id), { customerId: a.id, customerName: a.name, openPlay: op, items,
    transfer: { from: cur.name, fromCid: cur.cid ?? null, to: np.name, toCid: a.id, at: serverTimestamp(), by: me(), byName: meName() || null } });
  const due = o.status === "charged" ? o.balanceDue ?? 0 : 0;
  if (due && o.customerId !== a.id) {
    if (o.customerId) b.update(ref(t, "customers", o.customerId), { balance: increment(-due), updatedAt: serverTimestamp() });
    b.update(ref(t, "customers", a.id), { balance: increment(due), updatedAt: serverTimestamp() });
  }
  audit(b, `Open Play slot transferred: ${cur.name} → ${np.name} · ${cur.label ?? ""} · order ${o.orderNo} (${peso(o.total)})`, null, "money", "order", o.id);
  send(b, "Transfer");
}

/** Saves a level picked at check-in (creates the account if the player has none). Returns the account id. */
export function setLevelAtCheckIn(c: Account | null, name: string, avatar: string | null, level: string, handle: string | null = null): string {
  const t = T(), b = writeBatch(db), lu = { level, levelBy: "staff", levelUpdatedAt: serverTimestamp(), levelUpdatedBy: me(), updatedAt: serverTimestamp() };
  let id = c?.id;
  if (c) { b.update(ref(t, "customers", c.id), { ...lu, pref: c.pref ?? "near" }); useLive.setState((s) => ({ customers: s.customers.map((x) => (x.id === c.id ? { ...x, level, pref: x.pref ?? "near" } : x)) })); }
  else {
    const r = doc(col(t, "customers")), lim = (useLive.getState().settings.defaultCreditLimit as number | undefined) ?? 200000; id = r.id;
    b.set(r, { ...lu, name, nickname: null, reclubName: name, reclubHandle: handle, phone: null, email: null, duprId: null, avatar, pref: "near", balance: 0, creditLimit: lim, active: true, createdAt: serverTimestamp() });
    useLive.setState((s) => ({ customers: [...s.customers, { id: r.id, name, reclubName: name, reclubHandle: handle, level, pref: "near", balance: 0, creditLimit: lim, avatar } as Account] }));
  }
  if (useOP.getState().active) qLog(b, `${name}: level set to ${level} at check-in`);
  send(b, "Level");
  return id!;
}

const qSet = (b: WriteBatch, key: string, d: Record<string, unknown>) => {
  const a = useOP.getState().active!;
  b.set(ref(T(), "queuePlayers", key), { dateKey: dateKey(), sessionId: a.id, session: a.session, ...d }, { merge: true });
};
/** A rest, hold, left or back time on the player's queue document (for reports). */
const qEv = (s: QEvent["s"], at = Date.now()) => ({ ev: arrayUnion({ s, at }) });
export { qSet, qEv };

export function checkIn(pd: PaidDoc, on: boolean, cid?: string) {
  const b = writeBatch(db);
  b.update(ref(T(), "openPlayPaid", pd.key), on ? { checkedIn: true, checkedInAt: serverTimestamp(), checkedInBy: me(), ...(cid && cid !== pd.cid ? { cid } : {}) }
    : { checkedIn: false, checkedInAt: null, checkedInBy: null, checkedOut: false, checkedOutAt: null, checkedOutBy: null, checkedOutAuto: deleteField() });
  send(b, "Check-in");
}
export function checkOut(pd: PaidDoc, on: boolean) {
  const b = writeBatch(db), a = useOP.getState().active, live = a && a.session === pd.session;
  b.update(ref(T(), "openPlayPaid", pd.key), on ? { checkedOut: true, checkedOutAt: serverTimestamp(), checkedOutBy: me(), checkedOutAuto: deleteField() } : { checkedOut: false, checkedOutAt: null, checkedOutBy: null, checkedOutAuto: deleteField() });
  if (live) { qSet(b, pd.key, on ? { status: "left", pairId: null, ...qEv("left") } : { status: "available", waitSince: Date.now(), frozenWaitMs: 0, ...qEv("back") }); qLog(b, `${pd.name}: checked ${on ? "out" : "back in"}`); }
  send(b, "Check-out");
}

export function addManual(session: string, name: string, accountId: string | null) {
  const b = writeBatch(db);
  b.set(doc(col(T(), "openPlayManual")), { dateKey: dateKey(), session, name: name.trim(), accountId, by: me(), createdAt: serverTimestamp() });
  send(b, "Player");
}
export function removeManual(id: string) { const b = writeBatch(db); b.delete(ref(T(), "openPlayManual", id)); send(b, "Remove"); }

export function activateSession(s: ClubSession) {
  const b = writeBatch(db), courts = nCourts(), now = Date.now(), r = doc(col(T(), "openPlayActive"));
  // the same session again today, after an End by mistake: undo its automatic check-outs
  const back = Object.values(useOP.getState().paid).filter((p) => p.session === s.code && p.checkedOut && (p.checkedOutAuto === "end" || p.checkedOutAuto === "done"));
  back.forEach((p) => {
    b.update(ref(T(), "openPlayPaid", p.key), { checkedOut: false, checkedOutAt: null, checkedOutBy: null, checkedOutAuto: deleteField() });
    b.set(ref(T(), "queuePlayers", p.key), { dateKey: dateKey(), sessionId: r.id, session: s.code, status: "available", waitSince: now, frozenWaitMs: 0, ...qEv("back", now) }, { merge: true });
  });
  b.set(r, { dateKey: dateKey(), session: s.code, label: s.title, time: s.time ?? "", status: "active",
    courts: Object.fromEntries(Array.from({ length: courts }, (_, i) => [i + 1, { open: true }])), settings: {}, partnerCounts: {}, opponentCounts: {}, courtLog: [{ at: now, open: courts }], stoppedAt: null,
    activatedBy: me(), activatedAt: serverTimestamp(), leader: { uid: me(), name: meName(), at: Date.now() } });
  send(b, "Session");
}

/** Admin: Reclub club link and member price rules. */
export function saveOpenPlaySettings(clubUrl: string, rules: { from: number; to: number }[]) {
  const b = writeBatch(db), t = T();
  b.set(ref(t, "settings", "openplay"), { clubUrl: clubUrl.trim() || null, updatedAt: serverTimestamp() }, { merge: true });
  b.set(ref(t, "settings", "opPricing"), { rules, updatedAt: serverTimestamp() }, { merge: true });
  send(b, "Open Play settings");
}
