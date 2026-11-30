import { collection, doc, getDocFromServer, getDocs, getDocsFromServer, onSnapshot, query, serverTimestamp, where, writeBatch } from "firebase/firestore";
import { contactError, DEFAULT_TV, gcashRefOk, hourLabel, isCourtRentalName, LEVELS, localDay, MAX_ONLINE_HOURS, onlineBookingDocs, onlineSlots, peso, runsOf, SCHEDULE0, type DisplayState, type MenuItem, type OnlineContact, type OnlineSlot, type Schedule, type TvSettings } from "@pm/shared";
import { config, db } from "./init";
import { demoBusy, demoDisplay, demoPub } from "./demoData";

export interface Pub { venueName?: string; gcashQrUrl?: string | null; gcashName?: string | null; gcashNumber?: string | null; courtCount?: number; bookingNote?: string | null; schedule?: Partial<Schedule> }
export interface BookingState {
  status: "ready"; venue: string; note: string | null; date: string; courts: number;
  /** centavos per court-hour; null when the venue has no Court Rental price */
  price: number | null; slots: OnlineSlot[]; maxHours: number;
  /** null when the customer can only pay at the venue */
  gcash: { name: string | null; number: string | null; qrUrl: string | null } | null;
}
type Problem = { status: "loading" | "not-found" | "error" };
export type DisplayView = Problem | { status: "idle"; tv: TvSettings } | { status: "needs-reload" } | ({ status: "live"; tv: TvSettings; updatedAt: number } & DisplayState);

const DEMO = import.meta.env.MODE === "demo";
const col = (n: string) => collection(db, "companies", config.tenant, n);
const busyOn = (date: string) => query(col("busy"), where("date", "==", date));
const courtRate = (L: MenuItem[]) => L.filter((p) => isCourtRentalName(p.name) && p.active !== false && p.available !== false).sort((a, b) => a.price - b.price)[0]?.price ?? null;
let rate: Promise<number | null> | null = null;
// a failed load is not remembered, so the next call tries again
const loadRate = () => DEMO ? Promise.resolve(50000) : rate ??= getDocs(col("products")).then((s) => courtRate(s.docs.map((x) => x.data() as MenuItem))).catch(() => (rate = null));

function view(pub: Pub, taken: Set<string>, price: number | null, date: string): BookingState {
  const now = new Date(), courts = Math.max(1, pub.courtCount || 4);
  return {
    status: "ready", venue: pub.venueName || "Court booking", note: pub.bookingNote ?? null, date, courts, price, maxHours: MAX_ONLINE_HOURS,
    slots: onlineSlots({ sch: { ...SCHEDULE0, ...pub.schedule }, taken, date, courts, today: localDay(now), hourNow: now.getHours() }),
    gcash: price && (pub.gcashQrUrl || pub.gcashNumber) ? { name: pub.gcashName ?? null, number: pub.gcashNumber ?? null, qrUrl: pub.gcashQrUrl ?? null } : null,
  };
}

const booking = {
  /** Live availability of one date. Returns a function that stops it. */
  watch(date: string, cb: (s: BookingState | Problem) => void): () => void {
    let pub: Pub | null = null, taken: Set<string> | null = null, price: number | null = null, priced = false, on = true;
    const emit = () => { if (on && pub && taken && priced) cb(view(pub, taken, price, date)); };
    const problem = (status: Problem["status"]) => { if (on) cb({ status }); };
    problem("loading");
    void loadRate().then((p) => { price = p; priced = true; emit(); });
    if (DEMO) { pub = demoPub; taken = demoBusy(date); emit(); return () => { on = false; }; }
    const subs = [
      onSnapshot(doc(col("settings"), "public"), (s) => { pub = (s.data() as Pub) ?? null; if (pub) emit(); else if (!s.metadata.fromCache) problem("not-found"); }, () => problem("error")),
      onSnapshot(busyOn(date), (s) => { if (!taken && s.metadata.fromCache) return; taken = new Set(s.docs.map((x) => x.id)); emit(); }, () => problem("error")),
    ];
    const tick = setInterval(emit, 60_000); // hours pass even when nothing is booked
    return () => { on = false; clearInterval(tick); subs.forEach((u) => u()); };
  },

  /** Sends a request the venue approves. Throws an Error whose message can be shown to the customer. */
  async send(r: { date: string; slots: { court: number; hour: number }[]; contact: OnlineContact; payment?: "venue" | "gcash"; reference?: string }): Promise<{ total: number | null; hours: number }> {
    if (!r.slots.length) throw new Error("Pick a time first.");
    const cells = new Set(r.slots.map((s) => `${s.court}:${s.hour}`));
    if (cells.size > MAX_ONLINE_HOURS) throw new Error(`Pick up to ${MAX_ONLINE_HOURS} court-hours per request.`);
    const bad = contactError(r.contact);
    if (bad) throw new Error(bad);
    let s: BookingState;
    try {
      const [pub, taken, price] = DEMO ? [demoPub, demoBusy(r.date), 50000] as const
        : await Promise.all([getDocFromServer(doc(col("settings"), "public")).then((x) => (x.data() as Pub) ?? null), getDocsFromServer(busyOn(r.date)).then((x) => new Set(x.docs.map((y) => y.id))), loadRate()]);
      if (!pub) throw new Error("not found");
      s = view(pub, taken, price, r.date);
    } catch { throw new Error("Can't reach the venue. Check your connection and try again."); }
    // the rules stop double bookings but not event blocks or past hours, so check every slot here
    const free = new Set(s.slots.filter((x) => x.state === "free").map((x) => `${x.court}:${x.hour}`));
    if ([...cells].some((k) => !free.has(k))) throw new Error("Some of those times were just taken. Pick your times again.");
    const gcash = r.payment === "gcash";
    if (gcash && !s.gcash) throw new Error("GCash isn't available here. Choose Pay at venue.");
    if (gcash && !gcashRefOk(r.reference ?? "")) throw new Error("Enter the full reference number from your GCash receipt, or choose Pay at venue.");
    if (!DEMO) {
      const b = writeBatch(db);
      onlineBookingDocs({ date: r.date, runs: runsOf(cells), price: s.price, contact: r.contact, gcashRef: gcash ? r.reference! : null }).forEach((x) => {
        b.set(doc(col("courtBookings"), x.id), { ...x.booking, createdAt: serverTimestamp() });
        b.set(doc(col("busy"), x.id), x.busy);
      });
      try { await b.commit(); } catch { throw new Error("That time was just taken, or online booking is off. Pick another time."); }
    }
    return { total: s.price ? s.price * cells.size : null, hours: cells.size };
  },
};

const display = {
  /** Live Open Play queue and the TV look set by staff. Returns a function that stops it. */
  watch(cb: (d: DisplayView) => void): () => void {
    if (DEMO) { cb({ status: "live", tv: DEFAULT_TV, updatedAt: Date.now(), ...demoDisplay() }); return () => {}; }
    let tv: TvSettings | null = null, d: (DisplayState & { at: number }) | { active: false } | null = null;
    const emit = () => {
      if (!tv || !d) return;
      if (!d.active) return cb({ status: "idle", tv });
      // a queue device still on an old version writes another shape
      if (!("v" in d) || d.v !== 2) return cb({ status: "needs-reload" });
      const { at, ...rest } = d;
      cb({ status: "live", tv, updatedAt: at, ...rest });
    };
    cb({ status: "loading" });
    const subs = [
      onSnapshot(doc(col("public"), "tv"), (s) => { tv = { ...DEFAULT_TV, ...(s.data() as Partial<TvSettings> | undefined) }; emit(); }, () => { tv = DEFAULT_TV; emit(); }),
      onSnapshot(doc(col("public"), "display"), (s) => { if (!s.exists() && s.metadata.fromCache) return; d = (s.data() as typeof d) ?? { active: false }; emit(); }, () => cb({ status: "error" })),
    ];
    return () => subs.forEach((u) => u());
  },
};

const PM = { tenant: config.tenant, booking, display, format: { peso, hour: hourLabel, day: localDay }, levels: LEVELS.map(([name, short, , background, color]) => ({ name, short, background, color })) };
export type PMApi = typeof PM;
(globalThis as { PM?: PMApi }).PM = PM;
