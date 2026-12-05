/** Cart logic. Line and product shapes match V1 Firestore documents exactly. */
import type { PricedLine } from "../money";

export interface ModifierOption { id: string; name: string; priceDelta: number; default?: boolean }
export interface ModifierGroup {
  id: string; name: string; selection: "single" | "multiple"; required?: boolean;
  minSelect?: number; maxSelect?: number; options: ModifierOption[]; active?: boolean;
}
export interface PackageComponent { productId: string; name: string; categoryId: string; qty: number; price: number; track: boolean; mods?: string[] }
export interface MenuItem {
  id: string; name: string; categoryId: string; price: number;
  type?: "package"; components?: PackageComponent[];
  modifierGroupIds?: string[];
  /** coaching package: a coach is picked when booking */
  needsCoach?: boolean;
  /** coaching package: what the coach earns per package; part of the package price. null/missing = not set yet (can't be sold) */
  coachFee?: number | null;
  trackStock?: boolean; stockQty?: number | null; lowStockThreshold?: number | null;
  /** one size of an item: products with the same group + category show as one item with sizes */
  variant?: { group: string; label: string } | null;
  available?: boolean; active?: boolean; favorite?: boolean; sortOrder?: number;
  imageUrl?: string; searchKeywords?: string[];
  membershipPlanId?: string; memberPrice?: number | null; memLenN?: number; memLenU?: "months" | "days";
  lastCost?: number | null; lastCostAt?: string | null; lastRestockAt?: string | null; lastSupplier?: string | null;
}
export interface Category { id: string; name: string; icon?: string; sortOrder?: number; active?: boolean; /** "events": sales count as Events and tournaments income. */ stream?: "events" | null }

export interface ChosenModifier { groupId: string; optionId: string; name: string; priceDelta: number; forProduct?: string }
export interface CartLine extends PricedLine {
  lineId: string; productId: string; name: string; categoryId: string;
  unitPrice: number; qty: number; modifiers: ChosenModifier[]; note: string | null; track: boolean;
  pkg?: Omit<PackageComponent, "mods">[];
  origPrice?: number; ov?: { reason: string; by: "daily-pin"; at: string };
  /** membership plan line (V1 shape) */
  plan?: { id: string; n: number; u: "months" | "days" };
  /** regular price kept while a member price is used */
  srp?: number; memberId?: string;
  /** court time this line books (V1 shape): slots = court-hour doc ids */
  booking?: LineBooking;
  /** coach of a coaching line, with the package's coach fee at the time of sale */
  coach?: LineCoach;
}
/** fee: the package's coach fee per unit at sale. Lines sold before packages had a fee carry the coach's old hourly rates instead. */
export interface LineCoach { id: string; name: string; hours: number; fee?: number; clientRate?: number; payRate?: number }
export interface LineBooking { id: string; date: string; hour: number; hours: number; court: number; auto?: boolean; kind: "rental" | "coaching"; coachId?: string | null; coachStatus?: "pending" | "accepted" | "declined"; slots: string[]; packageId?: string }

const rid = () => crypto.randomUUID().replace(/-/g, "").slice(0, 8);

export function mkLine(p: MenuItem, modifiers: ChosenModifier[], note: string | null): CartLine {
  const pk = p.type === "package";
  return {
    lineId: rid(), productId: p.id, name: p.name, categoryId: p.categoryId, unitPrice: p.price, qty: 1,
    modifiers, note, track: pk ? false : !!p.trackStock,
    ...(pk ? { pkg: (p.components ?? []).map(({ productId, name, categoryId, qty, price, track }) => ({ productId, name, categoryId, qty, price, track })) } : {}),
    ...(p.membershipPlanId ? { plan: { id: p.membershipPlanId, n: p.memLenN || 1, u: p.memLenU || "months" }, track: false } : {}),
  };
}

export const lineSig = (l: CartLine) => `${l.productId}|${l.modifiers.map((m) => m.optionId).sort().join(",")}|${l.note ?? ""}`;

/** Adds a line, merging with an identical, non-overridden line (max 99). */
export function addLine(items: CartLine[], line: CartLine): CartLine[] {
  const i = line.booking ? -1 : items.findIndex((l) => !l.ov && !line.ov && !l.booking && lineSig(l) === lineSig(line));
  if (i < 0) return [...items, line];
  return items.map((l, k) => (k === i ? { ...l, qty: Math.min(99, l.qty + line.qty) } : l));
}

export const setQty = (items: CartLine[], lineId: string, qty: number): CartLine[] =>
  qty < 1 ? items.filter((l) => l.lineId !== lineId) : items.map((l) => (l.lineId === lineId ? { ...l, qty: Math.min(99, qty) } : l));

export function overridePrice(l: CartLine, newPrice: number, reason: string, atIso: string): CartLine {
  if (!Number.isInteger(newPrice) || newPrice < 0) throw new Error("Price must be zero or more.");
  return { ...l, origPrice: l.ov ? l.origPrice! : l.unitPrice, unitPrice: newPrice, ov: { reason, by: "daily-pin", at: atIso } };
}

/** Stock effect of a sale: packages count 0 themselves and deduct each component × line qty. */
export const stockUnits = (items: CartLine[]) =>
  items.flatMap((l) =>
    l.pkg
      ? [{ productId: l.productId, qty: 0, track: false }, ...l.pkg.map((c) => ({ productId: c.productId, qty: c.qty * l.qty, track: c.track }))]
      : [{ productId: l.productId, qty: l.qty, track: l.track }],
  );

export const cashChange = (received: number, due: number): { ok: true; change: number } | { ok: false; short: number } =>
  received >= due ? { ok: true, change: received - due } : { ok: false, short: due - received };

const isCourtRental = (name: string) => /court\s*rental/i.test(name);
/** Items that need more than a tap: court time opens the booking picker; plans need Membership on. */
export function productBlock(p: MenuItem): "booking" | "membership" | "coachFee" | null {
  if (p.membershipPlanId) return "membership";
  if (p.needsCoach && p.type === "package" && p.coachFee == null) return "coachFee";
  if (isCourtRental(p.name) || (p.type === "package" && (p.components ?? []).some((c) => isCourtRental(c.name)))) return "booking";
  return null;
}

/** A package's price: its items' prices plus the coach fee (coaching packages). */
export const packagePrice = (components: { price: number }[], coachFee: number | null | undefined) => components.reduce((s, c) => s + (c.price || 0), 0) + (coachFee ?? 0);

export const groupsOf = (ids: string[] | undefined, groups: ModifierGroup[]) =>
  (ids ?? []).map((id) => groups.find((g) => g.id === id)).filter((g): g is ModifierGroup => !!g && g.active !== false);

export const needsOptions = (p: MenuItem, groups: ModifierGroup[]) =>
  p.type === "package" ? (p.components ?? []).some((c) => groupsOf(c.mods, groups).length > 0) : groupsOf(p.modifierGroupIds, groups).length > 0;
