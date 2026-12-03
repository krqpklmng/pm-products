// Captures manual screenshots from the demo builds (demo data only).
//   npm run dev -w app -- --mode demo --port 5199
//   npm run dev -w console -- --mode demo --port 5198
//   node scripts/manual/shots.mjs
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");

const APP = process.env.APP_URL ?? "http://localhost:5199", CONSOLE = process.env.CONSOLE_URL ?? "http://localhost:5198";
const out = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "docs", "manual", "img");
// slug -> where to take its screenshot
export const SHOTS = {
  "sales-record": `${APP}/pos/pos`, orders: `${APP}/pos/ord`, shifts: `${APP}/admin/a_shift`, dashboard: `${APP}/admin/a_dash`, schedule: `${APP}/pos/sched`,
  accounts: `${APP}/pos/acct`, membership: `${APP}/admin/a_mem`, loyalty: `${APP}/admin/a_loy`, vouchers: `${APP}/pos/vc`, "open-play": `${APP}/pos/op`, queuing: `${APP}/pos/qu`,
  "tv-display": `${APP}/pkl/display`, "signup-page": `${APP}/pkl/join`, "court-bookings": `${APP}/pos/bk`, "online-booking": `${APP}/pkl/book`, coaches: `${APP}/admin/a_coach`,
  inventory: `${APP}/pos/inv`, expenses: `${APP}/admin/a_exp`, ledger: `${APP}/admin/a_led`, investors: `${APP}/admin/a_invr`, analytics: `${APP}/admin/a_an`, menu: `${APP}/admin/a_menu`,
  "general-settings": `${APP}/admin/a_set`, staff: `${APP}/admin/a_staff?superadmin`, permissions: `${APP}/admin/a_perm?superadmin`, "audit-log": `${APP}/admin/a_audit`, data: `${APP}/admin/a_data?superadmin`,
  console: `${CONSOLE}/`, "coach-app": `${APP}/pkl/coach?coach`,
};
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
const failed = [];
for (const [slug, url] of Object.entries(SHOTS)) {
  try {
    await page.goto(url, { waitUntil: "load" });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: resolve(out, `${slug}-1.png`) });
    console.log("ok", slug);
  } catch (e) { failed.push(slug); console.error("FAILED", slug, String(e).split("\n")[0]); }
}
await browser.close();
process.exit(failed.length ? 1 : 0);
