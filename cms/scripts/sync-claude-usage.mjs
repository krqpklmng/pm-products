// Sends PicklePOS Claude Code token totals to the pm-platform Worker. Counts only: no prompts, replies or file names.
// Run: npm run usage:sync      Preview without sending: npm run usage:preview
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readdirSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const root = join(homedir(), ".claude", "projects");
const files = [];
const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith(".jsonl")) files.push(p); } };
if (existsSync(root)) for (const d of readdirSync(root)) if (/PicklePOS/i.test(d)) walk(join(root, d));

// Streaming logs repeat a message; keep its most complete copy.
const messages = new Map();
for (const f of files) for await (const line of createInterface({ input: createReadStream(f) })) {
  let j; try { j = JSON.parse(line); } catch { continue; }
  const u = j.message?.usage, model = j.message?.model;
  if (j.type !== "assistant" || !u || !model || model === "<synthetic>" || !j.timestamp) continue;
  const id = j.message.id ?? j.uuid, old = messages.get(id);
  if (!old || (u.output_tokens ?? 0) >= (old.u.output_tokens ?? 0)) messages.set(id, { u, t: j.timestamp, model: u.speed === "fast" ? `${model}-fast` : model });
}

const days = {};
for (const { u, t, model } of messages.values()) {
  const day = new Date(Date.parse(t) + 8 * 3_600_000).toISOString().slice(0, 10); // Manila
  const c = ((days[day] ??= {})[model] ??= { req: 0, input: 0, output: 0, cw5m: 0, cw1h: 0, cacheRead: 0 });
  const h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  c.req++; c.input += u.input_tokens ?? 0; c.output += u.output_tokens ?? 0; c.cacheRead += u.cache_read_input_tokens ?? 0;
  c.cw1h += h; c.cw5m += Math.max(0, (u.cache_creation_input_tokens ?? 0) - h);
}

if (process.argv.includes("--preview")) {
  console.log(JSON.stringify(days, null, 1));
} else {
  const { PM_API_BASE, PM_USAGE_KEY } = process.env;
  if (!PM_API_BASE || !PM_USAGE_KEY) { console.error("Add PM_API_BASE and PM_USAGE_KEY to .env.usage (see docs/CMS.md)."); process.exit(1); }
  const source = createHash("sha256").update(hostname()).digest("hex").slice(0, 16);
  const r = await fetch(PM_API_BASE.replace(/\/$/, "") + "/usage/sync", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${PM_USAGE_KEY}` }, body: JSON.stringify({ source, days }) });
  if (!r.ok) { console.error(`Sync failed (${r.status}): ${await r.text()}`); process.exitCode = 1; }
  else console.log(`Synced ${Object.keys(days).length} days from ${files.length} logs.`);
}
