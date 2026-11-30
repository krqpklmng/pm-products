import { describe, expect, it } from "vitest";
import { fromCentavos, toCentavos, toSignedCentavos } from "./money";
describe("signed peso input", () => {
  it("keeps the minus for deductions", () => {
    expect(toSignedCentavos("-100")).toBe(-10000);
    expect(toSignedCentavos("-₱1,500.50")).toBe(-150050);
    expect(toSignedCentavos("250")).toBe(25000);
    expect(Number.isNaN(toSignedCentavos(""))).toBe(true);
    expect(fromCentavos(-10000)).toBe("-100.00");
  });
});
describe("peso input", () => {
  it("parses typed amounts", () => {
    expect(toCentavos("150.50")).toBe(15050);
    expect(toCentavos("₱1,500")).toBe(150000);
    expect(toCentavos("0")).toBe(0);
    expect(Number.isNaN(toCentavos(""))).toBe(true);
    expect(fromCentavos(34000)).toBe("340.00");
  });
});
