import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs script
import { buildHelpMap } from "./helpMap.mjs";

const mk = (files: Record<string, string>) => {
  const d = mkdtempSync(join(tmpdir(), "hm-"));
  for (const [n, c] of Object.entries(files)) writeFileSync(join(d, n), c);
  return d;
};
const fm = (tabs: string) => `---\ntitle: T\nmodule: core\ntabs: ${tabs}\nroles: [cashier]\n---\n# T\n`;

describe("buildHelpMap", () => {
  it("maps every tab to its page slug", () => {
    expect(buildHelpMap(mk({ "orders.md": fm("[ord, a_ord]"), "x.md": fm("[pos]") }))).toEqual({ ord: "orders", a_ord: "orders", pos: "x" });
  });
  it("ignores underscore files", () => {
    expect(buildHelpMap(mk({ "_t.md": fm("[pos]") }))).toEqual({});
  });
  it("throws when two pages share a tab", () => {
    expect(() => buildHelpMap(mk({ "a.md": fm("[pos]"), "b.md": fm("[pos]") }))).toThrow(/pos/);
  });
});
