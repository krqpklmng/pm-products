import { useEffect, useState } from "react";
import { onIdTokenChanged, signOut, type User } from "firebase/auth";
import { onSnapshot } from "firebase/firestore";
import type { Claims } from "@pm/shared";
import { auth, companyDoc } from "./firebase";

export interface Session { loading: boolean; user: User | null; claims: Claims | null; /** undefined = still loading */ coachId: string | null | undefined }

/** Auth + the coach profile linked to this login (staff/{uid}.coachId), same source as the web coach page. */
export function useSession(): Session {
  const [s, set] = useState<Session>({ loading: true, user: null, claims: null, coachId: undefined });
  useEffect(() => {
    let off = () => {};
    const stop = onIdTokenChanged(auth, async (user) => {
      off();
      if (!user) return set({ loading: false, user: null, claims: null, coachId: undefined });
      const c = (await user.getIdTokenResult()).claims as unknown as Partial<Claims>;
      const claims = c.t && c.r && c.m ? ({ t: c.t, r: c.r, lv: c.lv ?? 0, m: c.m, lim: c.lim ?? { courts: 0 } } as Claims) : null;
      set({ loading: false, user, claims, coachId: claims ? undefined : null });
      if (claims) off = onSnapshot(companyDoc(claims.t, "staff", user.uid), (d) => set((p) => ({ ...p, coachId: (d.data()?.coachId as string | undefined) ?? null })), () => set((p) => ({ ...p, coachId: null })));
    });
    return () => { stop(); off(); };
  }, []);
  return s;
}
export const signOutNow = () => signOut(auth);
