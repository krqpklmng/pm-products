import { useEffect, useState } from "react";
import { getDoc, query, where } from "firebase/firestore";
import type { ConsignMove, ConsignPayout } from "@pm/shared";
import { col, ref, useLive } from "./live";
import { useLiveQuery } from "./useQuery";

/** Moves in a dateKey range, for one consignor or all (null). */
export function useConsignMoves(consignorId: string | null, fromKey: string, toKey: string): ConsignMove[] {
  const tenant = useLive((s) => s.tenant);
  const by = consignorId ? [where("consignorId", "==", consignorId)] : [];
  return useLiveQuery<Omit<ConsignMove, "id">>(tenant ? query(col(tenant, "consignMoves"), ...by, where("dateKey", ">=", fromKey), where("dateKey", "<=", toKey)) : null, [tenant, consignorId, fromKey, toKey]).rows;
}

export function useConsignPayouts(consignorId: string | null): ConsignPayout[] {
  const tenant = useLive((s) => s.tenant);
  return useLiveQuery<Omit<ConsignPayout, "id">>(tenant ? (consignorId ? query(col(tenant, "consignPayouts"), where("consignorId", "==", consignorId)) : col(tenant, "consignPayouts")) : null, [tenant, consignorId]).rows;
}

/** Payout expenses that are fully paid. One read per id, no listener (read budget). */
export function usePaidExpenseIds(expenseIds: string[]): Set<string> {
  const tenant = useLive((s) => s.tenant), key = [...new Set(expenseIds)].sort().join(",");
  const [paid, setPaid] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    if (!tenant || !key) return setPaid(new Set());
    let live = true;
    Promise.all(key.split(",").map((id) => getDoc(ref(tenant, "expenses", id)).then((d) => (d.data()?.status === "paid" ? id : null), () => null)))
      .then((ids) => { if (live) setPaid(new Set(ids.filter((x): x is string => !!x))); });
    return () => { live = false; };
  }, [tenant, key]);
  return paid;
}

/** Moves not in a final payout (payoutId null), all consignors, for owed totals and the payout sheet. One equality filter, so no composite index.
 * shortcut: deliveries and pull-outs stay in this set forever; add a `type in` filter if the read count grows. */
export function useOpenMoves(): ConsignMove[] {
  const tenant = useLive((s) => s.tenant);
  return useLiveQuery<Omit<ConsignMove, "id">>(tenant ? query(col(tenant, "consignMoves"), where("payoutId", "==", null)) : null, [tenant]).rows;
}
