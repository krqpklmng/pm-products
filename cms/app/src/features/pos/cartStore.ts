import { create } from "zustand";
import { addLine, coachLinePrice, mkLine, overridePrice, setQty, type CartLine, type ChosenModifier, type LineBooking, type LineCoach, type MenuItem } from "@pm/shared";

/** What an online booking customer says they already sent. Staff check it before marking the order paid. */
/** A coaching line carries its coach; the coach's client price per hour is added to the package price. */
const withCoach = (l: CartLine, coach?: LineCoach): CartLine => (coach ? { ...l, coach, unitPrice: coachLinePrice(l.unitPrice, coach) } : l);
export interface OnlinePay { ref: string; total: number | null; verified?: boolean }
interface Draft { pay: OnlinePay | null; items: CartLine[]; disc: string; cust: string; cid: string | null }
interface Cart extends Draft {
  tenant: string | null;
  load(tenant: string): void;
  add(p: MenuItem, mods?: ChosenModifier[], note?: string | null, booking?: LineBooking, coach?: LineCoach): void;
  qty(lineId: string, qty: number): void;
  minusProduct(productId: string): void;
  override(lineId: string, price: number, reason: string): void;
  setDisc(id: string): void;
  setCust(name: string): void;
  pickAccount(id: string | null, name: string): void;
  /** Pay a court reservation: its lines go in as-is (V1 bkPay). */
  addRaw(lines: CartLine[], cust?: string | null, cid?: string | null, pay?: OnlinePay | null): void;
  clear(): void;
}
/** Bookings from one request share a payment; different payments are listed together. */
const joinPay = (a: OnlinePay | null, b: OnlinePay): OnlinePay => (!a || a.ref === b.ref ? b : a.ref.split(", ").includes(b.ref) ? a : { ref: `${a.ref}, ${b.ref}`, total: a.total != null && b.total != null ? a.total + b.total : null, verified: !!a.verified && !!b.verified });
const key = (t: string) => `pm.draft:${t}`;
const empty: Draft = { items: [], disc: "", cust: "", cid: null, pay: null };

/** The order being built. Survives reloads and switching tabs (saved per venue on this device). */
export const useCart = create<Cart>((set, get) => {
  const save = () => { const { tenant, items, disc, cust, cid, pay } = get(); if (tenant) try { localStorage.setItem(key(tenant), JSON.stringify({ items, disc, cust, cid, pay })); } catch { /* full or private */ } };
  const upd = (p: Partial<Draft>) => { set(p); save(); };
  return {
    ...empty, tenant: null,
    load(tenant) {
      if (get().tenant === tenant) return;
      let d = empty;
      try { d = { ...empty, ...JSON.parse(localStorage.getItem(key(tenant)) ?? "{}") }; } catch { /* corrupt draft */ }
      set({ ...d, tenant });
    },
    addRaw: (lines, cust, cid, pay) => upd({ items: [...get().items, ...lines], ...(pay ? { pay: joinPay(get().items.some((l) => l.booking) ? get().pay : null, pay) } : {}), ...(cust && !get().cust ? { cust, cid: cid ?? null } : {}) }),
    add: (p, mods = [], note = null, booking, coach) => upd({ items: addLine(get().items, withCoach(booking ? { ...mkLine(p, mods, note), booking } : mkLine(p, mods, note), coach)) }),
    qty: (id, q) => upd({ items: setQty(get().items, id, q) }),
    minusProduct(pid) {
      const l = [...get().items].reverse().find((x) => x.productId === pid);
      if (l) upd({ items: setQty(get().items, l.lineId, l.qty - 1) });
    },
    override: (id, price, reason) => upd({ items: get().items.map((l) => (l.lineId === id ? overridePrice(l, price, reason, new Date().toISOString()) : l)) }),
    setDisc: (disc) => upd({ disc }),
    setCust: (cust) => upd({ cust, cid: null }),
    pickAccount: (cid, cust) => upd({ cid, cust }),
    clear: () => upd(empty),
  };
});
