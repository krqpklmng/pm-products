import { describe, expect, it } from "vitest";
import type { MenuItem } from "./pos/cart";
import { bySize, groupStatus, groupVariants, statusText, variantName } from "./variants";

const P = (id: string, x: Partial<MenuItem> = {}): MenuItem & { id: string } => ({ id, name: id, categoryId: "merch", price: 60000, ...x });
const S = (id: string, label: string, x: Partial<MenuItem> = {}) => P(id, { name: variantName("Shirt", label), variant: { group: "Shirt", label }, ...x });

describe("variants", () => {
  it("orders sizes: known first, XXL with 2XL, then others", () => {
    expect(["2XL", "M", "xs", "Youth", "S", "XXL", "28"].sort(bySize)).toEqual(["xs", "S", "M", "2XL", "XXL", "28", "Youth"]);
  });

  it("names a size", () => expect(variantName(" Shirt ", "M")).toBe("Shirt – M"));

  it("groups sizes at the first size's spot, keeps others in place", () => {
    const out = groupVariants([P("ball"), S("l", "L"), P("cap"), S("m", "M")]);
    expect(out.map((x) => ("kind" in x ? `g:${x.sizes.map((s) => s.id).join(",")}` : x.id))).toEqual(["ball", "g:m,l", "cap"]);
  });

  it("a lone size and same group in another category stay apart", () => {
    const out = groupVariants([S("m", "M"), S("l", "L", { categoryId: "kids" })]);
    expect(out.map((x) => ("kind" in x ? "g" : x.id))).toEqual(["m", "l"]);
  });

  it("group key ignores case and spaces", () => {
    const out = groupVariants([S("m", "M"), P("l", { variant: { group: " shirt", label: "L" } })]);
    expect(out).toHaveLength(1);
  });

  it("status text", () => {
    const t = (stock: number[], low = 2) => statusText(groupStatus(stock.map((q, i) => S(`s${i}`, ["S", "M", "L", "XL"][i]!, { trackStock: true, stockQty: q, lowStockThreshold: low }))));
    expect(t([0, 0, 0])).toBe("Out of stock");
    expect(t([0, 5, 0])).toBe("S, L out");
    expect(t([0, 0, 0, 5])).toBe("3 sizes out");
    expect(t([5, 5, 1])).toBe("Low on L");
    expect(t([5, 5, 5])).toBeNull();
    expect(statusText(groupStatus([S("a", "M")]))).toBeNull(); // untracked
  });
});
