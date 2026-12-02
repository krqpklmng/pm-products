// Builds { tabKey: pageSlug } from manual front-matter.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pageFiles, parseFrontMatter } from "./check.mjs";

export function buildHelpMap(dir) {
  const map = {};
  for (const f of pageFiles(dir)) {
    const slug = f.replace(/\.md$/, "");
    const tabs = parseFrontMatter(readFileSync(join(dir, f), "utf8")).data.tabs;
    for (const t of Array.isArray(tabs) ? tabs : []) {
      if (map[t]) throw new Error(`tab "${t}" is used by both ${map[t]} and ${slug}`);
      map[t] = slug;
    }
  }
  return map;
}
