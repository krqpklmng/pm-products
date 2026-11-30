/** All money is integer centavos. Display only through `peso()`. */
export interface Modifier { priceDelta: number }
export interface PricedLine { unitPrice: number; qty: number; modifiers?: Modifier[] }
export type Discount = { type: "percent" | "fixed"; value: number };

const fmt = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
export const peso = (centavos: number): string => fmt.format(centavos / 100);

export const lineTotal = (l: PricedLine): number =>
  (l.unitPrice + (l.modifiers ?? []).reduce((s, m) => s + m.priceDelta, 0)) * l.qty;

export const subtotal = (items: PricedLine[]): number => items.reduce((s, l) => s + lineTotal(l), 0);

/** Percent rounds half up; fixed never exceeds the subtotal. */
export const discountAmount = (sub: number, d?: Discount | null): number =>
  !d ? 0 : d.type === "percent" ? Math.round((sub * d.value) / 100) : Math.min(d.value, sub);

export const total = (items: PricedLine[], d?: Discount | null): number => {
  const s = subtotal(items);
  return s - discountAmount(s, d);
};

export const change = (received: number, due: number): number => received - due;
