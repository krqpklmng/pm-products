import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs script
import { checkPages } from "./check.mjs";

const SECTIONS = ["What it does", "What you can do", "Settings", "Shows up in"];
const page = (fm: string, sections = SECTIONS, extra = "") => `---\n${fm}\n---\n# T\n${sections.map((s) => `## ${s}\ntext`).join("\n")}\n${extra}`;
const dir = (files: Record<string, string>) => {
  const d = mkdtempSync(join(tmpdir(), "manual-"));
  mkdirSync(join(d, "img"));
  for (const [n, c] of Object.entries(files)) writeFileSync(join(d, n), c);
  return d;
};
const TABS = ["pos", "ord"], MODS = ["core", "public"];
const ok = "title: A\nmodule: core\ntabs: [pos]\nroles: [cashier]";

describe("checkPages", () => {
  it("passes a valid page", () => {
    expect(checkPages(dir({ "a.md": page(ok) }), TABS, MODS).errors).toEqual([]);
  });
  it("fails when a section is missing", () => {
    const r = checkPages(dir({ "a.md": page(ok, SECTIONS.slice(0, 3)) }), TABS, MODS);
    expect(r.errors.join()).toContain("Shows up in");
  });
  it("fails when sections are out of order", () => {
    const r = checkPages(dir({ "a.md": page(ok, [SECTIONS[1], SECTIONS[0], SECTIONS[2], SECTIONS[3]]) }), TABS, MODS);
    expect(r.errors.length).toBeGreaterThan(0);
  });
  it("fails on unknown tab key, naming file and key", () => {
    const r = checkPages(dir({ "a.md": page("title: A\nmodule: core\ntabs: [nope]\nroles: [cashier]") }), TABS, MODS);
    expect(r.errors.join()).toMatch(/a\.md.*nope/);
  });
  it("fails when two pages share a tab", () => {
    const r = checkPages(dir({ "a.md": page(ok), "b.md": page(ok) }), TABS, MODS);
    expect(r.errors.join()).toContain("pos");
  });
  it("fails on unknown module", () => {
    const r = checkPages(dir({ "a.md": page("title: A\nmodule: zzz\ntabs: []\nroles: [cashier]") }), TABS, MODS);
    expect(r.errors.join()).toContain("zzz");
  });
  it("warns on missing screenshot without failing", () => {
    const r = checkPages(dir({ "a.md": page(ok, SECTIONS, "![x](img/x.png)") }), TABS, MODS);
    expect(r.errors).toEqual([]);
    expect(r.warnings.join()).toContain("img/x.png");
  });
  it("skips files starting with underscore", () => {
    expect(checkPages(dir({ "_t.md": "garbage" }), TABS, MODS).errors).toEqual([]);
  });
});
