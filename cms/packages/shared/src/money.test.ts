import { describe, expect, it } from "vitest";
import { change, discountAmount, lineTotal, peso, subtotal, total } from "./money";

describe("money", () => {
  it("lineTotal includes modifiers times qty", () => {
    expect(lineTotal({ unitPrice: 15000, qty: 2, modifiers: [{ priceDelta: 2000 }] })).toBe(34000);
  });
  it("subtotal sums lines", () => {
    expect(subtotal([{ unitPrice: 100, qty: 1 }, { unitPrice: 250, qty: 2 }])).toBe(600);
  });
  it("percent discount rounds half up", () => {
    expect(discountAmount(999, { type: "percent", value: 50 })).toBe(500);
  });
  it("fixed discount clamps to subtotal", () => {
    expect(discountAmount(300, { type: "fixed", value: 500 })).toBe(300);
    expect(discountAmount(300, undefined)).toBe(0);
  });
  it("total and change", () => {
    expect(total([{ unitPrice: 1000, qty: 1 }], { type: "percent", value: 20 })).toBe(800);
    expect(change(1000, 800)).toBe(200);
  });
  it("peso formats centavos", () => {
    expect(peso(123456)).toContain("1,234.56");
  });
});
