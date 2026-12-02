// Validates manual pages in cms/docs/manual against the page template.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, basename } from "node:path";

export const SECTIONS = ["What it does", "What you can do", "Settings", "Shows up in"];

/** Minimal front-matter reader: `key: value` and `key: [a, b]`. */
export function parseFrontMatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return { data: {}, body: text };
  const data = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z_-]+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    const v = kv[2].trim();
    data[kv[1]] = v.startsWith("[") ? v.slice(1, v.lastIndexOf("]")).split(",").map((s) => s.trim()).filter(Boolean) : v;
  }
  return { data, body: m[2] };
}

export const pageFiles = (dir) => readdirSync(dir).filter((f) => f.endsWith(".md") && !f.startsWith("_"));

export function checkPages(dir, tabs, modules) {
  const errors = [], warnings = [], owner = {};
  for (const f of pageFiles(dir)) {
    const { data, body } = parseFrontMatter(readFileSync(join(dir, f), "utf8"));
    for (const k of ["title", "module", "tabs", "roles"]) if (data[k] == null) errors.push(`${f}: missing front-matter "${k}"`);
    if (data.module && !modules.includes(data.module)) errors.push(`${f}: unknown module "${data.module}"`);
    for (const t of Array.isArray(data.tabs) ? data.tabs : []) {
      if (!tabs.includes(t)) errors.push(`${f}: unknown tab "${t}"`);
      else if (owner[t]) errors.push(`${f}: tab "${t}" is already used by ${owner[t]}`);
      else owner[t] = f;
    }
    const heads = [...body.matchAll(/^## (.+?)\s*$/gm)].map((h) => h[1]);
    let last = -1;
    for (const s of SECTIONS) {
      const i = heads.indexOf(s);
      if (i < 0) errors.push(`${f}: missing section "${s}"`);
      else if (i < last) errors.push(`${f}: section "${s}" is out of order`);
      else last = i;
    }
    for (const img of body.matchAll(/!\[[^\]]*\]\((img\/[^)\s]+)\)/g)) if (!existsSync(join(dir, img[1]))) warnings.push(`${basename(f)}: missing screenshot ${img[1]}`);
  }
  return { errors, warnings };
}
