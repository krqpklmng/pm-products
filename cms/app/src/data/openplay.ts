import { create } from "zustand";
import { deleteField, onSnapshot, query, setDoc, where, type Unsubscribe } from "firebase/firestore";
import { cleanTitle, dateKey, pickSession, type AutoOut, type ClubSession, type PaidSlot, type QMatch, type QSettings, type QueueDoc, type RcPlayer } from "@pm/shared";
import { api, ApiError } from "@/lib/api";
import { col, ref } from "./live";
import { onSignedOut } from "@/lib/signOutHooks";

/** A session's player limit, kept because Reclub drops finished sessions from the club page. */
export interface OpLimit { cap: number; day: string; title: string; hour: number; start: string; manual?: boolean }
/** recordResults: ask who won at End game, and show a leaderboard on the TV at End session. */
export interface OpConfig { clubUrl?: string; limits?: Record<string, OpLimit>; recordResults?: boolean; [k: string]: unknown }
export interface PaidDoc extends PaidSlot {
  key: string; label?: string; guest?: boolean; sec?: string | null; voucher?: string | null; payMethod?: string; payRef?: string | null;
  orderId?: string; orderNo?: string; dateKey: string; settled?: boolean; transferredFrom?: { name: string } | null; checkedInAt?: { toMillis(): number } | null; checkedOutAt?: { toMillis(): number } | null;
  /** Set when End session checked them out. */
  checkedOutAuto?: AutoOut | null;
}
export interface ManualDoc { id: string; dateKey: string; session: string; name: string; accountId?: string | null }
export interface CourtState { open: boolean; closing?: boolean }
export interface ActiveSession {
  id: string; dateKey: string; session: string; label: string; time?: string; status: "active" | "ended"; courts?: Record<string, CourtState>;
  settings?: Partial<QSettings>; partnerCounts?: Record<string, number>; opponentCounts?: Record<string, number>; leader?: { uid: string; name: string; at: number } | null;
  /** Matchmaking stopped at (ms): no new matches, the remaining ones finish. */
  /** Standings show on the TV until this time (ms), from "Show on TV". */
  boardUntil?: number | null;
  stoppedAt?: number | null; courtLog?: { at: number; open: number }[]; activatedAt?: { toMillis(): number } | null; endedAt?: { toMillis(): number } | null;
}
export interface QueueLog { id: string; text: string; byName?: string; createdAt?: { toMillis(): number } | null; sessionId?: string | null }
export interface SessionData { loading?: boolean; error?: string; players?: RcPlayer[]; sections?: Record<string, { players?: RcPlayer[] }>; hosts?: RcPlayer[]; fee?: number | null; title?: string; at?: number }

interface OP {
  tenant: string | null; cfg: OpConfig; rules: { from: number; to: number }[];
  paid: Record<string, PaidDoc>; manual: ManualDoc[]; active: ActiveSession | null; queue: Record<string, QueueDoc & { sessionId?: string }>; matches: QMatch[]; logs: QueueLog[];
  sessions: ClubSession[]; sessionsAt: number; sessErr: string; sessBusy: boolean; data: Record<string, SessionData>; sel: string; loaded: boolean; demo?: boolean;
}
export const useOP = create<OP>(() => ({
  tenant: null, cfg: {}, rules: [], paid: {}, manual: [], active: null, queue: {}, matches: [], logs: [],
  sessions: [], sessionsAt: 0, sessErr: "", sessBusy: false, data: {}, sel: "", loaded: false,
}));

let subs: Unsubscribe[] = [];
/** Today's Open Play + queue listeners. Started once per venue when an Open Play screen first opens; small daily sets. */
export function startOpenPlay(tenant: string) {
  if (useOP.getState().demo || (useOP.getState().tenant === tenant && subs.length)) return;
  subs.forEach((u) => u()); subs = [];
  const dk = dateKey(), today = (n: string) => query(col(tenant, n), where("dateKey", "==", dk)), quiet = () => {};
  useOP.setState({ tenant });
  subs.push(
    onSnapshot(ref(tenant, "settings", "openplay"), (s) => useOP.setState({ cfg: (s.data() as OpConfig) ?? {} }), quiet),
    onSnapshot(ref(tenant, "settings", "opPricing"), (s) => useOP.setState({ rules: (s.data()?.rules as OP["rules"]) ?? [] }), quiet),
    onSnapshot(today("openPlayPaid"), (s) => useOP.setState({ paid: Object.fromEntries(s.docs.map((d) => [d.id, { ...(d.data() as PaidDoc), key: d.id }])), loaded: true }), quiet),
    onSnapshot(today("openPlayManual"), (s) => useOP.setState({ manual: s.docs.map((d) => ({ ...(d.data() as ManualDoc), id: d.id })) }), quiet),
    onSnapshot(today("openPlayActive"), (s) => useOP.setState({ active: s.docs.map((d) => ({ ...(d.data() as ActiveSession), id: d.id })).find((x) => x.status === "active") ?? null }), quiet),
    onSnapshot(today("queuePlayers"), (s) => useOP.setState({ queue: Object.fromEntries(s.docs.map((d) => [d.id, d.data() as QueueDoc])) }), quiet),
    onSnapshot(today("queueMatches"), (s) => useOP.setState({ matches: s.docs.map((d) => ({ ...(d.data() as QMatch), id: d.id })) }), quiet),
    onSnapshot(today("queueLogs"), (s) => useOP.setState({ logs: s.docs.map((d) => ({ ...(d.data() as QueueLog), id: d.id })).sort((a, b) => (b.createdAt?.toMillis() ?? 9e15) - (a.createdAt?.toMillis() ?? 9e15)) }), quiet),
  );
}

onSignedOut(() => {
  subs.forEach((u) => u()); subs = [];
  useOP.setState(useOP.getInitialState(), true);
});

const why = (e: unknown) => (e instanceof ApiError ? ((e.data as { error?: string }).error ?? e.code) : e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Couldn't reach the Reclub reader. Check your connection.");

/** Club sessions from Reclub (cached 5 minutes). */
export async function loadSessions(force = false) {
  const s = useOP.getState();
  if (s.demo) return;
  if (!s.cfg.clubUrl) return useOP.setState({ sessErr: "Add your Reclub club link in Settings > Open Play." });
  if (!force && s.sessions.length && Date.now() - s.sessionsAt < 300_000) return;
  useOP.setState({ sessBusy: true, sessErr: "" });
  try {
    const j = await api<{ ok: boolean; sessions?: ClubSession[]; error?: string }>(`/reclub?club=${encodeURIComponent(s.cfg.clubUrl)}`);
    const sessions = (j.sessions ?? []).map((x) => ({ ...x, title: cleanTitle(x.title) || x.code }));
    const sel = sessions.some((x) => x.code === useOP.getState().sel) ? useOP.getState().sel : pickSession(sessions, dateKey(), Date.now());
    useOP.setState({ sessions, sessionsAt: Date.now(), sel });
    if (sel) void loadPlayers(sel, force);
  } catch (e) { useOP.setState({ sessErr: why(e) }); }
  useOP.setState({ sessBusy: false });
}

/** Players of one Reclub meet (cached 1 minute). Accepts both reader response shapes. */
export async function loadPlayers(code: string, force = false) {
  const st = useOP.getState(), sess = st.sessions.find((x) => x.code === code), cur = st.data[code];
  if (!sess?.url || st.demo) return;
  if (!force && cur?.players && Date.now() - (cur.at ?? 0) < 60_000) return;
  const put = (d: SessionData) => useOP.setState((s) => ({ data: { ...s.data, [code]: d } }));
  put({ ...cur, loading: true });
  try {
    const j = await api<{ ok: boolean; players?: RcPlayer[]; sections?: SessionData["sections"]; hosts?: RcPlayer[]; fee?: number; title?: string; slots?: number | null }>(`/reclub?url=${encodeURIComponent(sess.url)}`);
    put({ players: (j.sections ? j.sections.confirmed?.players : j.players) ?? [], sections: j.sections ?? { confirmed: { players: j.players ?? [] } }, title: j.title,
      fee: Number.isFinite(j.fee) ? j.fee! : null, hosts: j.hosts ?? j.sections?.hosts?.players ?? [], at: Date.now() });
    if (j.slots && st.cfg.limits?.[code]?.cap !== j.slots) saveLimit(sess, j.slots);
  } catch (e) { put({ error: why(e) }); }
}

/** Keeps a session's slot limit for Analytics, and drops the ones older than 45 days. */
export function saveLimit(s: ClubSession, cap: number, manual = false) {
  const { tenant, cfg, demo } = useOP.getState();
  if (!tenant) return;
  const v: OpLimit = { cap, day: s.day, title: s.title, hour: s.hour, start: s.start, manual };
  if (demo) return useOP.setState({ cfg: { ...cfg, limits: { ...cfg.limits, [s.code]: v } } });
  const old = dateKey(new Date(Date.now() - 45 * 864e5));
  const drop = Object.fromEntries(Object.entries(cfg.limits ?? {}).filter(([, l]) => l.day < old).map(([c]) => [c, deleteField()]));
  return setDoc(ref(tenant, "settings", "openplay"), { limits: { ...drop, [s.code]: v } }, { merge: true }).catch(() => {});
}

export function saveRecordResults(on: boolean) {
  const { tenant, cfg, demo } = useOP.getState();
  if (!tenant || !!cfg.recordResults === on) return;
  useOP.setState({ cfg: { ...cfg, recordResults: on } });
  if (!demo) void setDoc(ref(tenant, "settings", "openplay"), { recordResults: on }, { merge: true }).catch(() => {});
}

export const SECTIONS = [["confirmed", "Confirmed"], ["waitlisted", "Waitlisted"], ["requested", "Requested"], ["manual", "Added manually"], ["host", "Hosted by"]] as const;
const pk = (p: RcPlayer) => (p.handle || p.name || "").toLowerCase();
/** Everyone listed for a session: Reclub sections, manual adds, then hosts (V1 opList). */
export function listFor(code: string, s: Pick<OP, "data" | "manual"> = useOP.getState()): RcPlayer[] {
  const d = s.data[code], sc = d?.sections ?? {}, hs = d?.hosts ?? [], hk = new Set(hs.map(pk));
  return [
    ...(["confirmed", "waitlisted", "requested"] as const).flatMap((k) => (sc[k]?.players ?? []).filter((p) => !hk.has(pk(p))).map((p) => ({ ...p, sec: k }))),
    ...s.manual.filter((m) => m.session === code).map((m) => ({ id: null, handle: null, name: m.name, avatar: null, guest: true, manual: m.id, acct: m.accountId ?? undefined, sec: "manual" })),
    ...hs.map((p) => ({ ...p, guest: false, sec: "host" })),
  ];
}
export const isUnpaid = (x?: PaidDoc) => x?.payMethod === "charge" && !x.settled;
