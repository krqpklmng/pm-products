import { query, where } from "firebase/firestore";
import { col, useLive } from "./live";
import { useLiveQuery } from "./useQuery";
import type { EarningsCopy } from "./coachEarningsPure";
export { earningsCopy, type EarningsCopy } from "./coachEarningsPure";

/** The coach's own payouts (coach-safe copies). */
export function useCoachEarnings(coachId: string) {
  const t = useLive((s) => s.tenant);
  return useLiveQuery<EarningsCopy>(t ? query(col(t, "coachEarnings"), where("coachId", "==", coachId)) : null, [t, coachId]);
}
