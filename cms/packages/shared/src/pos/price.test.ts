import { describe, expect, it } from "vitest";
import { priceChanged } from "./price";

describe("price changed", () => {
  it("a new item is not a change", () => expect(priceChanged(null, 6000)).toBe(false));
  it("the same price is not a change", () => expect(priceChanged({ price: 6000 }, 6000)).toBe(false));
  it("a different price is", () => expect(priceChanged({ price: 6000 }, 7000)).toBe(true));
});
