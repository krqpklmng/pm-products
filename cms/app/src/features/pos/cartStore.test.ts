import { expect, it } from "vitest";
import type { CartLine } from "@pm/shared";
import { useCart } from "./cartStore";

it("keeps a booking added before the POS page opens", () => {
  useCart.getState().load("t1"); // what Pay in POS does first
  useCart.getState().addRaw([{ lineId: "a", qty: 1 } as CartLine], "Dan", null, { ref: "1", total: 1, verified: true });
  useCart.getState().load("t1"); // POS page opening
  expect(useCart.getState().items).toHaveLength(1);
  expect(useCart.getState().pay?.verified).toBe(true);
});
