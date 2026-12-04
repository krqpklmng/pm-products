import { useMemo } from "react";
import { create } from "zustand";
import { collection, doc, onSnapshot, query, where, type Unsubscribe } from "firebase/firestore";
import type { Account, CoachProfile, Category, ConsignItem, Consignor, MenuItem, ModifierGroup, PinDoc, OrderDoc } from "@pm/shared";
import { db } from "@/firebase/init";
import { onSignedOut } from "@/lib/signOutHooks";

export interface DiscountPreset { id: string; label: string; type: "percent" | "fixed"; value: number; active: boolean }
export interface MainSettings {
  venueName?: string; receiptFooter?: string; gcashQrUrl?: string; gcashName?: string; gcashNumber?: string; quickCashAmounts?: number[];
  discountPresets?: DiscountPreset[]; courtCount?: number; membershipEnabled?: boolean; defaultCreditLimit?: number;
  memberIdPrefix?: string; memberGraceDays?: number; memberExpiringDays?: number; loyaltyEnabled?: boolean; loyaltyEvery?: number; loyaltyVoucherDays?: number;
  /** Card payments: on in Settings, and the Ledger account they settle into. */ cardEnabled?: boolean; cardAccountId?: string | null;
  /** Show the Customer field at checkout open. */ askCustomer?: boolean;
  /** Investors module: the day the venue opened, and whether admins may see who owns what. */ openedOn?: string | null; investorAdmins?: boolean; [k: string]: unknown;
}
export interface Shift {
  id: string; status: "open" | "closed"; openingCash: number; openedBy: string; openedAt?: { toMillis(): number } | null;
  deviceCode?: string; dateKey: string; closedAt?: { toMillis(): number } | null; countedCash?: number | null; expectedCash?: number | null;
  variance?: number | null; varianceNote?: string | null; totals?: Record<string, number> | null; openedByName?: string;
}
export interface Settlement {
  id: string; customerId: string; allocations: { orderId: string; amount: number }[]; amount: number; method: "cash" | "gcash_maya" | "card" | "credit";
  referenceNo: string | null; receivedBy: string; shiftId: string; status: "active" | "reversed"; reverseReason?: string | null; reversalShiftId?: string | null;
  createdAt?: { toMillis(): number } | null;
}
export type Order = Omit<OrderDoc, "status" | "payment"> & { status: "paid" | "void" | "charged"; payment: Omit<OrderDoc["payment"], "method"> & { method: string }; id: string; createdAt?: { toMillis(): number } | null; voidReason?: string; voidedAt?: unknown; loyalty?: boolean; slotCancelled?: unknown };

interface Live {
  tenant: string | null;
  categories: Category[]; products: (MenuItem & { id: string })[]; groups: ModifierGroup[];
  settings: MainSettings; pin: PinDoc | null; shift: Shift | null; shiftOrders: Order[]; pending: number;
  customers: Account[]; shiftSettlements: Settlement[]; shiftReversals: Settlement[]; memberLast: number;
  /** this shift's membership dues and cash taken out of the drawer (restocks, expenses) — V1 sDues/sPay/sExp */
  shiftDues: { method: string; amount: number }[]; shiftRestockPay: { amount: number }[]; shiftExpensePay: { amount: number }[];
  /** Ledger moves of this shift's drawer cash */
  shiftMoves: { from: string | null; to: string | null; amount: number; fee?: number; status: string }[];
  /** coach profiles (crew with the Coaches module) */
  coaches: CoachProfile[];
  /** consignment: items by productId (inactive kept so late sales still resolve) and consignors */
  consign: Record<string, ConsignItem>; consignors: Consignor[];
  staffName: string; ready: { menu: boolean; shift: boolean };
  error: string | null;
}
export const useLive = create<Live>(() => ({
  tenant: null, categories: [], products: [], groups: [], settings: {}, pin: null, shift: null, shiftOrders: [], pending: 0,
  customers: [], shiftSettlements: [], shiftReversals: [], memberLast: 0, shiftDues: [], shiftRestockPay: [], shiftExpensePay: [], shiftMoves: [],
  coaches: [], consign: {}, consignors: [], staffName: "", ready: { menu: false, shift: false }, error: null,
}));

export const DEFAULT_PRESETS: DiscountPreset[] = [{ id: "snr", label: "Senior/PWD 20%", type: "percent", value: 20, active: true }];
export const presets = (s: MainSettings) => (s.discountPresets ?? DEFAULT_PRESETS).filter((p) => p.active);
export const quickCash = (s: MainSettings) => s.quickCashAmounts ?? [10000, 20000, 50000, 100000];

const byOrder = <T extends { sortOrder?: number; name?: string; id: string }>(a: T, b: T) =>
  (Number.isFinite(+a.sortOrder!) ? +a.sortOrder! : 1e6) - (Number.isFinite(+b.sortOrder!) ? +b.sortOrder! : 1e6) || String(a.name ?? "").localeCompare(String(b.name ?? "")) || a.id.localeCompare(b.id);

export const col = (tenant: string, name: string) => collection(db, "companies", tenant, name);
export const ref = (tenant: string, name: string, id: string) => doc(db, "companies", tenant, name, id);

let subs: Unsubscribe[] = [];
let shiftSubs: Unsubscribe[] = [];
const fail = (what: string) => (e: Error) => useLive.setState({ error: `${what}: ${e.message}` });

/** Live listeners for the POS. Small, stable sets only (cost: reads come from cache after the first load). */
export function startLive(tenant: string, uid: string) {
  if (useLive.getState().tenant === tenant && subs.length) return;
  stopLive();
  useLive.setState({ tenant });
  subs.push(
    onSnapshot(query(col(tenant, "categories"), where("active", "==", true)), (s) => {
      useLive.setState((st) => ({ categories: s.docs.map((d) => ({ ...(d.data() as Category), id: d.id })).sort(byOrder), ready: { ...st.ready, menu: true } }));
    }, fail("Menu")),
    onSnapshot(query(col(tenant, "products"), where("active", "==", true)), (s) => {
      useLive.setState({ products: s.docs.map((d) => ({ ...(d.data() as MenuItem), id: d.id })).sort(byOrder) });
    }, fail("Products")),
    onSnapshot(col(tenant, "modifierGroups"), (s) => {
      useLive.setState({ groups: s.docs.map((d) => ({ ...(d.data() as ModifierGroup), id: d.id })).filter((g) => g.active !== false) });
    }, fail("Options")),
    onSnapshot(ref(tenant, "settings", "main"), (s) => useLive.setState({ settings: (s.data() as MainSettings) ?? {} }), fail("Settings")),
    onSnapshot(ref(tenant, "settings", "dailyPin"), (s) => useLive.setState({ pin: (s.data() as PinDoc) ?? null }), () => {}),
    onSnapshot(col(tenant, "customers"), (s) => {
      useLive.setState({ customers: s.docs.map((d) => ({ ...(d.data() as Account), id: d.id })).filter((c) => c.active !== false).sort((a, b) => (b.balance ?? 0) - (a.balance ?? 0) || a.name.localeCompare(b.name)) });
    }, () => {}),
    onSnapshot(ref(tenant, "counters", "members"), (s) => useLive.setState((st) => ({ memberLast: Math.max(st.memberLast, (s.data()?.last as number) ?? 0) })), () => {}),
    onSnapshot(col(tenant, "coaches"), (s) => {
      useLive.setState({ coaches: s.docs.map((d) => ({ ...(d.data() as Omit<CoachProfile, "id">), id: d.id, uid: (d.data().uid as string | null) ?? null })).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)) });
    }, () => {}),
    onSnapshot(col(tenant, "consignItems"), (s) => useLive.setState({ consign: Object.fromEntries(s.docs.map((d) => [d.id, d.data() as ConsignItem])) }), () => {}),
    onSnapshot(col(tenant, "consignors"), (s) => {
      useLive.setState({ consignors: s.docs.map((d) => ({ ...(d.data() as Omit<Consignor, "id">), id: d.id })).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)) });
    }, () => {}),
    onSnapshot(ref(tenant, "staff", uid), (s) => useLive.setState({ staffName: (s.data()?.name as string) ?? "" }), () => {}),
    onSnapshot(query(col(tenant, "shifts"), where("status", "==", "open")), (s) => {
      const d = s.docs[0];
      const shift = d ? ({ ...(d.data() as Omit<Shift, "id">), id: d.id }) : null;
      const prev = useLive.getState().shift?.id;
      useLive.setState((st) => ({ shift, ready: { ...st.ready, shift: true } }));
      if (shift?.id !== prev) watchShift(tenant, shift?.id ?? null);
    }, fail("Shift")),
  );
}

function watchShift(tenant: string, shiftId: string | null) {
  shiftSubs.forEach((u) => u()); shiftSubs = [];
  if (!shiftId) return useLive.setState({ shiftOrders: [], pending: 0, shiftSettlements: [], shiftReversals: [], shiftDues: [], shiftRestockPay: [], shiftExpensePay: [], shiftMoves: [] });
  const st = (k: "shiftSettlements" | "shiftReversals") => (s: { docs: { id: string; data(): unknown }[] }) => useLive.setState({ [k]: s.docs.map((d) => ({ ...(d.data() as Settlement), id: d.id })) } as Partial<Live>);
  shiftSubs.push(
    onSnapshot(query(col(tenant, "settlements"), where("shiftId", "==", shiftId)), st("shiftSettlements"), () => {}),
    onSnapshot(query(col(tenant, "settlements"), where("reversalShiftId", "==", shiftId)), st("shiftReversals"), () => {}),
    onSnapshot(query(col(tenant, "duesPayments"), where("shiftId", "==", shiftId)), (s) => useLive.setState({ shiftDues: s.docs.map((d) => d.data() as { method: string; amount: number }) }), () => {}),
    onSnapshot(query(col(tenant, "restocks"), where("payment.shiftId", "==", shiftId)), (s) => useLive.setState({ shiftRestockPay: s.docs.map((d) => d.data() as { status?: string; total?: number; payment?: { status?: string; source?: string; amount?: number } })
      .filter((x) => x.status !== "void" && x.payment?.status === "paid" && x.payment.source === "drawer").map((x) => ({ amount: x.payment!.amount ?? x.total ?? 0 })) }), () => {}),
    onSnapshot(query(col(tenant, "expensePayments"), where("shiftId", "==", shiftId)), (s) => useLive.setState({ shiftExpensePay: s.docs.map((d) => d.data() as { status?: string; source?: string; amount: number })
      .filter((x) => x.status === "active" && x.source === "drawer").map((x) => ({ amount: x.amount })) }), () => {}),
  );
  shiftSubs.push(onSnapshot(query(col(tenant, "ledgerEntries"), where("drawer", "==", true), where("shiftId", "==", shiftId)), (s) => useLive.setState({ shiftMoves: s.docs.map((d) => d.data() as Live["shiftMoves"][number]) }), () => {}));
  shiftSubs.push(onSnapshot(query(col(tenant, "orders"), where("shiftId", "==", shiftId)), { includeMetadataChanges: true }, (s) => {
    useLive.setState({ shiftOrders: s.docs.map((d) => ({ ...(d.data() as OrderDoc), id: d.id })), pending: s.docs.filter((d) => d.metadata.hasPendingWrites).length });
  }, fail("Orders")));
}

export function stopLive() {
  subs.forEach((u) => u()); subs = [];
  shiftSubs.forEach((u) => u()); shiftSubs = [];
  // Full reset: a kept shift would stop its orders from being watched again, and a kept error would never clear.
  useLive.setState(useLive.getInitialState(), true);
}
onSignedOut(stopLive);

/** Category ids marked "Count as events income" (Menu › Categories). */
export function useEventCats(): ReadonlySet<string> {
  const cats = useLive((s) => s.categories);
  return useMemo(() => new Set(cats.filter((c) => c.stream === "events").map((c) => c.id)), [cats]);
}
