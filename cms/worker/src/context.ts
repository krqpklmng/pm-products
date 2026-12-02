import type { Claims, LicenseMirror, Matrix } from "@pm/shared";
import { customToken, parseServiceAccount, type ServiceAccount } from "./google/serviceAccount";
import { Firestore } from "./google/firestore";
import { createUser, deleteUser, setClaims, setDisabled, setPassword } from "./google/identity";
import { Rtdb } from "./google/rtdb";

export interface Env {
  LICENSING_SA: string;            // secret: service-account JSON of pm-licensing
  LICENSING_DB_URL: string;        // var: pm-licensing Realtime Database URL
  PRODUCTS: string;                // var: JSON {"pos": {"projectId": "...", "saSecret": "POS_SA"}}
  ALLOWED_ORIGINS?: string;        // var: comma-separated, "*" = any
  [secret: string]: unknown;
}

export interface StaffDoc { uid: string; role: string; active: boolean; name?: string; username?: string; email?: string; coachId?: string; pushTokens?: string[]; deleted?: boolean }
export interface CoachDoc { id: string; name: string; active: boolean; uid: string | null; email: string }
/** coachBookings/{group}: only what the notifier needs. */
export interface CoachCopyDoc { coachId: string; coachStatus: string; clientName: string; date: string; notifiedAt?: number }
export interface PushMessage { to: string; title: string; body: string; data?: Record<string, unknown>; channelId?: string; sound?: string }
export interface SessionNode { uid: string; userName?: string; deviceLabel: string; startedAt: number }

/** A signed-in user of a product app; tenant/role come ONLY from the verified token. */
export interface ProductUser { uid: string; tenant: string; role: string; name?: string }

/** Everything route handlers need for one product, injectable for tests. */
export interface ProductCtx {
  productId: string;
  getMirror(tenant: string): Promise<LicenseMirror | null>;
  listStaff(tenant: string): Promise<StaffDoc[]>;
  createUser(email: string, password: string, name: string): Promise<string>;
  setClaims(uid: string, claims: Claims | Record<string, never> | null): Promise<void>;
  writeStaff(tenant: string, uid: string, data: Omit<StaffDoc, "uid"> & Record<string, unknown>): Promise<void>;
  listSessions(tenant: string): Promise<Record<string, SessionNode>>;
  putSession(tenant: string, deviceId: string, node: SessionNode): Promise<void>;
  deleteSession(tenant: string, deviceId: string): Promise<void>;
  mintDeviceToken(tenant: string, deviceId: string): Promise<string>;
  setDisabled?(uid: string, disabled: boolean): Promise<void>;
  setPassword?(uid: string, password: string): Promise<void>;
  /** removes the Firebase Auth user; already-gone users count as deleted */
  deleteUser?(uid: string): Promise<void>;
  getStaff?(tenant: string, uid: string): Promise<StaffDoc | null>;
  writeMirror?(tenant: string, mirror: LicenseMirror): Promise<void>;
  seed?(tenant: string, name: string): Promise<void>;
  listCoaches?(tenant: string): Promise<CoachDoc[]>;
  getCoach?(tenant: string, id: string): Promise<CoachDoc | null>;
  writeCoach?(tenant: string, id: string, data: Record<string, unknown>): Promise<void>;
  newId?(): string;
  getCoachCopy?(tenant: string, group: string): Promise<CoachCopyDoc | null>;
  writeCoachCopy?(tenant: string, group: string, data: Record<string, unknown>): Promise<void>;
  sendPush?(messages: PushMessage[]): Promise<void>;
  /** settings/permissions matrix (Coaches permissions) */
  getMatrix?(tenant: string): Promise<Matrix | undefined>;
}

export interface ProductConfig { projectId: string; saSecret: string }
export function productConfig(env: Env, productId: string): ProductConfig {
  const all = JSON.parse(env.PRODUCTS || "{}") as Record<string, ProductConfig>;
  const c = all[productId];
  if (!c) throw new Error(`Unknown product ${productId}`);
  return c;
}

export function makeProductCtx(env: Env, productId: string): ProductCtx {
  const cfg = productConfig(env, productId);
  const sa: ServiceAccount = parseServiceAccount(env[cfg.saSecret] as string | undefined, cfg.saSecret);
  const licSa = parseServiceAccount(env.LICENSING_SA, "LICENSING_SA");
  const fs = new Firestore(sa);
  const rtdb = new Rtdb(licSa, env.LICENSING_DB_URL);
  const sess = (t: string) => `sessions/${t}/${productId}`;
  return {
    productId,
    getMirror: (t) => fs.get<LicenseMirror>(`companies/${t}/license/current`),
    listStaff: async (t) => (await fs.list<Omit<StaffDoc, "uid">>(`companies/${t}/staff`)).map(({ id, ...d }) => ({ ...d, uid: id })),
    getStaff: async (t, uid) => { const d = await fs.get<Omit<StaffDoc, "uid">>(`companies/${t}/staff/${uid}`); return d ? { ...d, uid } : null; },
    createUser: (e, p, n) => createUser(sa, e, p, n),
    setClaims: (uid, c) => setClaims(sa, uid, c as Record<string, unknown> | null),
    setDisabled: (uid, d) => setDisabled(sa, uid, d),
    setPassword: (uid, p) => setPassword(sa, uid, p),
    deleteUser: (uid) => deleteUser(sa, uid),
    writeStaff: (t, uid, data) => fs.set(`companies/${t}/staff/${uid}`, data, Object.keys(data)),
    writeMirror: (t, m) => fs.set(`companies/${t}/license/current`, { ...m, updatedAt: Date.now() }),
    seed: async (t, name) => {
      await fs.set(`companies/${t}/settings/branding`, { name }, ["name"]);
      await fs.set(`companies/${t}/settings/main`, { name }, ["name"]);
    },
    listCoaches: async (t) => (await fs.list<Omit<CoachDoc, "id">>(`companies/${t}/coaches`)).map((d) => ({ ...d, uid: d.uid ?? null, email: d.email ?? "" })),
    getCoach: async (t, id) => { const d = await fs.get<Omit<CoachDoc, "id">>(`companies/${t}/coaches/${id}`); return d ? { ...d, id, uid: d.uid ?? null, email: d.email ?? "" } : null; },
    writeCoach: (t, id, data) => fs.set(`companies/${t}/coaches/${id}`, data, Object.keys(data)),
    getMatrix: async (t) => (await fs.get<{ matrix?: Matrix }>(`companies/${t}/settings/permissions`))?.matrix,
    getCoachCopy: (t, g) => fs.get<CoachCopyDoc>(`companies/${t}/coachBookings/${g}`),
    writeCoachCopy: (t, g, data) => fs.set(`companies/${t}/coachBookings/${g}`, data, Object.keys(data)),
    sendPush: async (messages) => {
      const r = await fetch("https://exp.host/--/api/v2/push/send", { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(messages) });
      if (!r.ok) throw new Error(`Expo push: ${r.status}`);
    },
    newId: () => crypto.randomUUID().replace(/-/g, "").slice(0, 20),
    listSessions: async (t) => (await rtdb.get<Record<string, SessionNode>>(sess(t))) ?? {},
    putSession: (t, d, node) => rtdb.put(`${sess(t)}/${d}`, node),
    deleteSession: (t, d) => rtdb.del(`${sess(t)}/${d}`),
    mintDeviceToken: (t, d) => customToken(licSa, `dev_${t}_${d}`.slice(0, 128), { c: t, p: productId, d }),
  };
}

/** Licensing project data access (owner routes). */
export function licensingFs(env: Env) {
  return new Firestore(parseServiceAccount(env.LICENSING_SA, "LICENSING_SA"));
}
