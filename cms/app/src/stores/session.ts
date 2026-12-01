import { create } from "zustand";
import { onIdTokenChanged, signOut, type User } from "firebase/auth";
import { onSnapshot } from "firebase/firestore";
import type { Claims, LicenseMirror, Matrix } from "@pm/shared";
import { auth, companyDoc } from "@/firebase/init";
import { tenantFromEmail } from "@/lib/staffEmail";
import { api } from "@/lib/api";
import { shouldRefresh } from "@/lib/licenseRefresh";
import { runSignOutHooks } from "@/lib/signOutHooks";

export interface Branding { name?: string; logoUrl?: string; receiptHeader?: string }

interface SessionState {
  loading: boolean;
  user: User | null;
  claims: Claims | null;
  platformOwner: boolean;
  license: LicenseMirror | null;
  matrix: Matrix | undefined;
  branding: Branding;
  /** coach profile linked to this login (staff/{uid}.coachId); undefined while loading */
  coachId: string | null | undefined;
  now: number;
  signOut: () => Promise<void>;
}

export const useSession = create<SessionState>(() => ({
  loading: true, user: null, claims: null, platformOwner: false, license: null, matrix: undefined, branding: {}, coachId: undefined,
  now: Date.now(),
  signOut: () => signOut(auth),
}));

let unsubs: (() => void)[] = [];
const refreshTried = new Set<string>();
let lastRefresh: { version: number; at: number } | null = null;
const stopListeners = () => { unsubs.forEach((u) => u()); unsubs = []; };

/** Starts auth + license listeners once. Refreshes the token when the license mirror is newer than the token. */
export function startSession() {
  setInterval(() => useSession.setState({ now: Date.now() }), 30_000);
  onIdTokenChanged(auth, async (user) => {
    stopListeners();
    // Firestore restarts open listeners without a login, which fails with "insufficient permissions": close them first.
    const prev = useSession.getState().user;
    if (prev && prev.uid !== user?.uid) runSignOutHooks();
    if (!user) return useSession.setState({ loading: false, user: null, claims: null, platformOwner: false, license: null, matrix: undefined, branding: {}, coachId: undefined });
    const res = await user.getIdTokenResult();
    const c = res.claims as unknown as Partial<Claims> & { pa?: boolean };
    const claims = c.t && c.r && c.m ? ({ t: c.t, r: c.r, lv: c.lv ?? 0, m: c.m, lim: c.lim ?? { courts: 0 } } as Claims) : null;
    // V1 staff account without V2 claims: ask the Worker to activate it once (proved by its own staff doc).
    const tenant = tenantFromEmail(user.email);
    if (!claims && tenant && !refreshTried.has(user.uid)) {
      refreshTried.add(user.uid);
      try {
        await api("/claims/refresh", { tenant });
        await user.getIdToken(true); // re-enters this listener with claims
        return;
      } catch { /* tenant not activated yet or not staff: fall through to "not activated" screen */ }
    }
    useSession.setState({ loading: false, user, claims, platformOwner: c.pa === true, coachId: undefined });
    if (!claims) return useSession.setState({ coachId: null });
    const t = claims.t;
    unsubs.push(
      onSnapshot(companyDoc(t, "license", "current"), (s) => {
        const lic = (s.data() as LicenseMirror | undefined) ?? null;
        useSession.setState({ license: lic });
        if (lic && shouldRefresh(lic.version, claims.lv, lastRefresh, Date.now())) {
          lastRefresh = { version: lic.version, at: Date.now() };
          void user.getIdToken(true); // fires onIdTokenChanged again with the new claims
        }
      }),
      onSnapshot(companyDoc(t, "settings", "permissions"), (s) => useSession.setState({ matrix: (s.data()?.matrix as Matrix) ?? undefined }), () => {}),
      onSnapshot(companyDoc(t, "staff", user.uid), (s) => useSession.setState({ coachId: (s.data()?.coachId as string | undefined) ?? null }), () => useSession.setState({ coachId: null })),
      onSnapshot(companyDoc(t, "settings", "branding"), (s) => useSession.setState({ branding: (s.data() as Branding) ?? {} }), () => {}),
    );
  });
}
