/** Product sizes: each size is its own product; `variant` groups them for display only. */
import type { MenuItem } from "./pos/cart";

const KNOWN = ["XXS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL"];
const ALIAS: Record<string, string> = { XXL: "2XL", XXXL: "3XL" };

export function sizeRank(label: string): number {
  const u = label.trim().toUpperCase(), i = KNOWN.indexOf(ALIAS[u] ?? u);
  return i < 0 ? 100 : i;
}
export const bySize = (a: string, b: string) => sizeRank(a) - sizeRank(b) || (sizeRank(a) < 100 ? 0 : a.localeCompare(b, undefined, { numeric: true }));
export const variantName = (group: string, label: string) => `${group.trim()} – ${label.trim()}`;

export interface VariantGroup<T> { kind: "group"; key: string; group: string; categoryId: string; sizes: T[] }
export const groupKey = (p: Pick<MenuItem, "variant" | "categoryId">) => (p.variant?.group.trim() ? `${p.categoryId}|${p.variant.group.trim().toLowerCase()}` : null);

/** Collapses sizes of one item (same group name and category) into one entry at the first size's position. */
export function groupVariants<T extends MenuItem>(list: T[]): (T | VariantGroup<T>)[] {
  const by = new Map<string, T[]>();
  for (const p of list) { const k = groupKey(p); if (k) by.set(k, [...(by.get(k) ?? []), p]); }
  const seen = new Set<string>(), out: (T | VariantGroup<T>)[] = [];
  for (const p of list) {
    const k = groupKey(p), sizes = k ? by.get(k)! : [];
    if (!k || sizes.length < 2) { out.push(p); continue; }
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ kind: "group", key: k, group: p.variant!.group.trim(), categoryId: p.categoryId, sizes: [...sizes].sort((a, b) => bySize(a.variant!.label, b.variant!.label)) });
  }
  return out;
}

export function groupStatus(sizes: MenuItem[]) {
  const t = sizes.filter((s) => s.trackStock), lbl = (s: MenuItem) => s.variant?.label ?? s.name;
  const out = t.filter((s) => (s.stockQty ?? 0) <= 0), low = t.filter((s) => (s.stockQty ?? 0) > 0 && (s.stockQty ?? 0) <= (s.lowStockThreshold ?? -1));
  return { out: out.map(lbl), low: low.map(lbl), allOut: t.length > 0 && out.length === sizes.length };
}

export function statusText(s: ReturnType<typeof groupStatus>): string | null {
  if (s.allOut) return "Out of stock";
  if (s.out.length) return s.out.length > 2 ? `${s.out.length} sizes out` : `${s.out.join(", ")} out`;
  if (s.low.length) return `Low on ${s.low.length > 2 ? `${s.low.length} sizes` : s.low.join(", ")}`;
  return null;
}
