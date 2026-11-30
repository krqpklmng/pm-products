// Reclub scraping (club list ported from V1 "Reclub worker.js"; meet pages in reclub/parseMeet.ts).
// GET /reclub?url=https://reclub.co/m/XXXX  → players; GET /reclub?club=https://reclub.co/clubs/@x → sessions.
/* eslint-disable */
// @ts-nocheck
import { parseMeet } from "../reclub/parseMeet";
export async function reclub(q: URLSearchParams, H: Record<string, string>): Promise<Response> {
    const out = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: H });
    try {
      if (q.get("club")) { const o = await listClub(q.get("club"), !!q.get("debug")); return out(o, o.ok ? 200 : o.status || 400); }
      const t = new URL(q.get("url") || "");
      if (t.protocol !== "https:" || !(t.hostname === "reclub.co" || t.hostname.endsWith(".reclub.co")) || !t.pathname.startsWith("/m/")) return out({ ok: false, error: "Only https://reclub.co/m/... links are allowed." }, 400);
      const r = await fetch(t.href, { headers: { "user-agent": "Mozilla/5.0 (compatible; POS-OpenPlay/1.0)", "accept-language": "en" }, cf: { cacheTtl: 30 } });
      if (!r.ok) return out({ ok: false, error: "Reclub returned " + r.status }, 502);
      return out({ ok: true, ...parseMeet(await r.text()) });
    } catch (e) { return out({ ok: false, error: e.message || "Failed" }, 500); }
}

// ---- Club page: list upcoming sessions -------------------------------------------------
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
async function listClub(clubUrl, debug) {
  let u; try { u = new URL(clubUrl); } catch { return { ok: false, error: "Bad club link." }; }
  // only Reclub club pages, so the worker can't be used as an open proxy
  if (u.protocol !== "https:" || !(u.hostname === "reclub.co" || u.hostname.endsWith(".reclub.co")) || !u.pathname.startsWith("/clubs/")) return { ok: false, error: "Only https://reclub.co/clubs/... links are allowed." };
  const r = await fetch(u.href, { headers: { "user-agent": "Mozilla/5.0 (compatible; POS-OpenPlay/1.0)", "accept-language": "en" }, cf: { cacheTtl: 60 } });
  if (!r.ok) return { ok: false, status: 502, error: "Reclub returned " + r.status };
  const html = await r.text();
  const dec = t => t.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;|&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
  // flatten to text, keeping links as [[href|label]]
  let text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<a\b[^>]*?href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, h, t) => ` [[${h}|${t.replace(/<[^>]*>/g, " ")}]] `)
    .replace(/<[^>]*>/g, " ");
  text = dec(text).replace(/\s+/g, " ");
  const i = text.search(/Upcoming Activities/i); if (i >= 0) text = text.slice(i);
  const j = text.search(/Past Activities/i); if (j >= 0) text = text.slice(0, j);
  if (debug) return { ok: true, sample: text.slice(0, 5000) };

  const re = /((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*),?\s+([A-Z][a-z]{2})[a-z]*\s+(\d{1,2})\s*@\s*(\d{1,2}):(\d{2})\s*([AP]M)\s*\[\[([^|\]]*\/m\/([A-Za-z0-9]+))\|([^\]]*)\]\]/g;
  const hits = [...text.matchAll(re)], nowPH = new Date(Date.now() + 8 * 36e5), p2 = x => String(x).padStart(2, "0"), sessions = [];
  hits.forEach((m, n) => {
    const [, dow, mon, dd, hh, mi, ap, , code, title] = m, mo = MONTHS[mon.toLowerCase()]; if (!mo) return;
    const hour = +hh % 12 + (ap === "PM" ? 12 : 0); let y = nowPH.getUTCFullYear(); if (mo < nowPH.getUTCMonth() + 1 - 6) y++;   // e.g. Jan shown in December
    const tail = text.slice(m.index + m[0].length, hits[n + 1]?.index).slice(0, 160);
    sessions.push({ code, url: "https://reclub.co/m/" + code, title: title.trim(), date: `${dow.slice(0, 3)}, ${mon} ${+dd}`, time: `${+hh}:${mi} ${ap}`, day: `${y}${p2(mo)}${p2(dd)}`, hour,
      start: `${y}-${p2(mo)}-${p2(dd)}T${p2(hour)}:${mi}:00+08:00`, counts: [...tail.matchAll(/(\d+)\s+(Confirmed|Waitlisted|Requested)/g)].map(c => c[0]).join(" · ") });
  });
  if (!sessions.length) return { ok: false, error: "No upcoming sessions found on the club page." };
  return { ok: true, sessions };
}