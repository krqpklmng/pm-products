import { expect, it } from "vitest";
import { checkUrl, fitSize } from "./shrinkImage";

it("only shrinks", () => {
  expect(fitSize(4000, 2000, 1600)).toEqual([1600, 800]);
  expect(fitSize(100, 50, 360)).toEqual([100, 50]);
  expect(fitSize(5000, 1, 360)).toEqual([360, 1]);
});
it("rejects big images", () => {
  expect(() => checkUrl("data:" + "x".repeat(700_001))).toThrow("That image is too large. Choose a smaller one.");
  expect(checkUrl("data:ok")).toBe("data:ok");
});
