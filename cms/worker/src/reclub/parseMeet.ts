// Reads one public Reclub meet page: confirmed, waitlisted and requested players, hosts and the per-player fee.
export interface MeetPlayer { id: string | null; handle: string | null; name: string; avatar: string | null; guest: boolean }
export interface MeetSection { count: number; players: MeetPlayer[] }
export interface Meet { title: string; count: number; players: MeetPlayer[]; sections: Record<"confirmed" | "waitlisted" | "requested", MeetSection>; hosts: MeetPlayer[]; fee: number | null; slots: number | null }

const decode = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;|&apos;/gi, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
const strip = (s: string) => decode(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
const handleOf = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

/** Players in one slice of the page. Waitlist rows link the photo and the name separately, so photos are matched by handle. */
function readPlayers(html: string): MeetPlayer[] {
  const D = "\u0001", players: MeetPlayer[] = [], seen = new Set<string>(), photos = new Map<string, string>();
  const add = (name: string, handle: string | null, avatar: string | null) => {
    if (!name || (handle && seen.has(handle))) return;
    if (handle) seen.add(handle);
    players.push({ id: handle || (avatar?.match(/(\d+)\.\w+/)?.[1] ?? null), handle, name, avatar, guest: !handle });
  };
  const lines = html
    .replace(/<a\b[^>]*href="[^"]*\/players\/@([^"?#]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, h: string, inner: string) => {
      const im = inner.match(/<img[^>]*src="([^"]*user-avatars[^"]*)"/i);
      return `\n§P${D}${h}${D}${strip(inner)}${D}${im?.[1] ?? ""}\n`;
    })
    .replace(/<img\b[^>]*src="([^"]*user-avatars[^"]*)"[^>]*>/gi, `\n§I${D}$1\n`)
    .replace(/<[^>]*>/g, "\n").split("\n").map((x) => x.trim()).filter(Boolean);
  let img: string | null = null, guestNext = false;
  for (const l of lines) {
    if (l.startsWith("§I" + D)) { img = l.slice(3); continue; }
    if (l.startsWith("§P" + D)) {
      const [h = "", n = "", a = ""] = l.slice(3).split(D), handle = handleOf(h);
      if (a) photos.set(handle, a);
      add(n, handle, a || photos.get(handle) || img);
      img = null; guestNext = false;
      continue;
    }
    const g = l.match(/^\+1(?:\s+(.+))?$/);
    if (g && !g[1]) { guestNext = true; continue; }
    if (g?.[1] || guestNext) { add(decode(g?.[1] ?? l), null, img); guestNext = false; img = null; }
  }
  return players;
}

/** Player limit of the meet. Only the page's embedded Nuxt data has it: a flat list where object fields point to other entries. */
function readSlots(page: string): number | null {
  try {
    const raw = page.match(/<script\b[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i)?.[1];
    const data = raw ? (JSON.parse(raw) as unknown) : null;
    if (!Array.isArray(data)) return null;
    for (const key of ["referenceCode", "name"]) {
      const meet = data.find((x): x is Record<string, number> => !!x && typeof x === "object" && !Array.isArray(x) && "numPlayers" in x && key in x);
      const n: unknown = meet ? data[meet.numPlayers!] : null;
      if (typeof n === "number" && Number.isInteger(n) && n > 0) return n;
    }
  } catch { /* the page changed: no limit, the rest still reads */ }
  return null;
}

export function parseMeet(page: string): Meet {
  const title = strip(page.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  const html = page.replace(/<script\b[\s\S]*?<\/script>/gi, "");
  const headRe = /<p\b[^>]*>\s*(Confirmed|Waitlisted|Requested|Maybe)\s*(?:<[^>]*>\s*)*[·•]\s*(?:<[^>]*>\s*)*(\d+)/g;
  const heads = [...html.matchAll(headRe)].map((m) => ({ name: m[1]!.toLowerCase(), count: Number(m[2]), from: m.index, body: m.index + m[0].length }));
  const tail = html.search(/id="MeetStatus_bar"|<footer\b/), end = tail < 0 ? html.length : tail;
  const section = (name: string): MeetSection => {
    const i = heads.findIndex((h) => h.name === name), h = heads[i];
    if (!h) return { count: 0, players: [] };
    const players = readPlayers(html.slice(h.body, heads[i + 1]?.from ?? Math.max(end, h.body)));
    return { count: h.count || players.length, players };
  };
  const sections = { confirmed: section("confirmed"), waitlisted: section("waitlisted"), requested: section("requested") };
  const hi = html.search(/>\s*Hosted By\s*</i), hEnd = heads.find((h) => h.from > hi)?.from ?? end;
  const hosts = hi < 0 ? [] : readPlayers(html.slice(hi + 1, hEnd)).filter((p) => p.handle);
  const fm = html.match(/Per Player\s*(?:<[^>]*>|\s)*[·•]?\s*₱\s*([\d,]+(?:\.\d+)?)/i);
  return { title, count: sections.confirmed.count, players: sections.confirmed.players, sections, hosts, fee: fm ? Math.round(Number(fm[1]!.replace(/,/g, "")) * 100) : null, slots: readSlots(page) };
}
