// Sample Open Play evenings for the Analytics > Open Play demo, played by the real queue engine.
import { DEFAULT_QS, isoPlus, LEVELS, planTick, todayISO, type QEvent, type QMatch, type QPlayer } from "@pm/shared";
import { demo } from "./data/opReport";
import { useLive } from "./data/live";

const NAMES = ["Ana Reyes", "Ben Cruz", "Carla Medina", "Dan Lopez", "Ella Ramos", "Francis Tan", "Gia Mendoza", "Hans Villar", "Ivy Castro", "Joey Lim", "Kara Flores", "Leo Aquino", "Mika Torres", "Nico Bautista", "Olive Garcia", "Paolo Rivera", "Quinn Sy", "Rica Navarro", "Sam Uy", "Tess Dizon", "Vince Ong", "Wena Cortez", "Yani Perez", "Zia Lopez", "Alma Diaz", "Bong Roque", "Cita Luna", "Dom Abad"];
const LV = [3, 4, 3, 2, 4, 3, 2, 5], MIN = 60000;

export function seedOpenPlay() {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const raw = { runs: [], slots: [], matches: [], queue: {} } as NonNullable<typeof demo.raw>;
  const lvOf = (i: number) => (i === 25 ? 0 : LV[i % 8]!), has = (m: QMatch, k: string) => m.team1.includes(k) || m.team2.includes(k);
  useLive.setState((s) => ({ customers: [...s.customers, ...NAMES.map((name, i) => ({ id: `d${i}`, name, reclubHandle: `d${i}`, level: LEVELS[lvOf(i) - 1]?.[0] ?? null, pref: i === 3 ? "same" : "near", balance: 0, creditLimit: 200000 }))] as never }));
  for (let d = 1; d <= 55; d += 3) {
    const iso = isoPlus(todayISO(), -d), dk = iso.replaceAll("-", ""), T0 = Date.parse(`${iso}T18:00:00+08:00`), sid = `demo${d}`, code = `E1${d}`, old = d > 40, END = T0 + 180 * MIN, STOP = T0 + 165 * MIN;
    const who = NAMES.map((_, i) => i).filter((i) => (i < 2 ? d > 18 : rnd() < 0.75)), ev: Record<string, QEvent[]> = {}, gone: Record<string, number> = {}, key = (i: number) => `${dk}_${code}_d${i}`;
    const arr = Object.fromEntries(who.map((i) => [key(i), T0 + Math.round(rnd() * 50 - 8) * MIN])), idx = Object.fromEntries(who.map((i) => [key(i), i])), log = (k: string, s: QEvent["s"], at: number) => { (ev[k] ??= []).push({ s, at }); };
    const P: QPlayer[] = who.map((i) => ({ key: key(i), name: NAMES[i]!, lv: lvOf(i), pref: i === 3 ? "same" : "near", status: "left", waitSince: 0, frozen: 0, holdUntil: 0, games: 0, pairId: i < 2 ? "g" : null, gs: i < 2 ? 2 : 0 }));
    const M: QMatch[] = [];
    for (let t = T0; t < END; t += MIN) {
      P.forEach((p) => { if (p.status === "left" && !gone[p.key] && t >= arr[p.key]!) { p.status = "available"; p.waitSince = Math.max(T0, arr[p.key]!); } });
      M.filter((m) => m.status === "playing" && t - m.startedAt! >= m.limit! * MIN).forEach((m) => { m.status = "done"; m.endedAt = t; P.filter((p) => has(m, p.key)).forEach((p) => { p.games++; p.waitSince = t; }); });
      const busy = (k: string) => M.some((m) => ["ready", "called", "playing"].includes(m.status) && has(m, k));
      P.forEach((p) => {
        if (p.status === "available" && !busy(p.key)) {
          if (t > T0 + 95 * MIN && rnd() < 0.006) { p.status = "left"; gone[p.key] = t; log(p.key, "left", t); }
          else if (p.games > 1 && rnd() < 0.004) { p.status = "rest"; log(p.key, "rest", t); }
        } else if (p.status === "rest" && rnd() < 0.08) { p.status = "available"; p.waitSince = t; log(p.key, "back", t); }
      });
      const open = t < T0 + 45 * MIN ? 3 : 4, r = planTick({ players: P, matches: M, settings: DEFAULT_QS, openCourts: open, courts: Array.from({ length: open }, (_, k) => ({ n: k + 1, open: true })), partnerCounts: {}, opponentCounts: {}, now: t, stopped: t >= STOP });
      M.filter((m) => r.cancel.includes(m.id)).forEach((m) => { m.status = "cancelled"; m.endedAt = t; });
      r.call.forEach((c) => Object.assign(M.find((x) => x.id === c.id)!, { status: "called", court: c.court, calledAt: t }));
      r.create.forEach((c, k) => M.push({ id: `${sid}_${M.length}`, sessionId: sid, status: c.court ? "called" : "ready", court: c.court ?? null, team1: c.team1, team2: c.team2, tier: c.tier, noTeams: false, formedAt: t + k, calledAt: c.court ? t : null }));
      M.filter((m) => m.status === "called" && t - m.calledAt! >= MIN).forEach((m) => { m.status = "playing"; m.startedAt = t; m.limit = 11 + Math.round(rnd() * 6); if (!old) m.lv = Object.fromEntries([...m.team1, ...m.team2].map((k) => [k, P.find((p) => p.key === k)!.lv])); });
    }
    M.forEach((m) => { if (m.status === "playing") { m.status = "done"; m.endedAt = END; } else if (m.status !== "done") m.status = "cancelled"; });
    raw.runs.push({ id: sid, dateKey: dk, session: code, label: "Evening Open Play", status: "ended", activatedAt: T0, endedAt: END, settings: {}, courts: { 1: { open: true }, 2: { open: true }, 3: { open: true }, 4: { open: true } }, ...(old ? {} : { stoppedAt: STOP, courtLog: [{ at: T0, open: 3 }, { at: T0 + 45 * MIN, open: 4 }] }) });
    raw.matches.push(...M);
    P.forEach((p) => {
      const i = idx[p.key]!, last = Math.max(STOP, ...M.filter((m) => m.status === "done" && has(m, p.key)).map((m) => m.endedAt!));
      raw.slots.push({ key: p.key, session: code, name: p.name, handle: `d${i}`, cid: `d${i}`, checkedIn: true, checkedInAt: arr[p.key]!, ...(old ? {} : { checkedOut: true, checkedOutAt: gone[p.key] ?? last, checkedOutAuto: gone[p.key] ? "left" : "done" }) });
      raw.queue[p.key] = { status: gone[p.key] || !old ? "left" : "available", ...(old ? {} : { ev: ev[p.key] ?? [] }) };
    });
  }
  demo.raw = raw;
}
