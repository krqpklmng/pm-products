import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import type { CoachProfile } from "@pm/shared";
import { db } from "./firebase";

export interface CoachCtx { tenant: string; coachId: string; name: string; coach: CoachProfile }
const Ctx = createContext<CoachCtx | null>(null);
export const useCoach = () => useContext(Ctx)!;

/** Loads the coach profile once, then renders the tabs. */
export function CoachProvider({ tenant, coachId, children }: { tenant: string; coachId: string; children: ReactNode }) {
  const [coach, setCoach] = useState<CoachProfile | null>(null);
  useEffect(() => onSnapshot(doc(db, "companies", tenant, "coaches", coachId),
    (d) => setCoach({ ...(d.data() as Omit<CoachProfile, "id">), id: coachId, name: (d.data()?.name as string | undefined) ?? "Coach" }),
    () => setCoach({ id: coachId, name: "Coach" } as CoachProfile)), [tenant, coachId]);
  return coach ? <Ctx.Provider value={{ tenant, coachId, name: coach.name, coach }}>{children}</Ctx.Provider> : null;
}
