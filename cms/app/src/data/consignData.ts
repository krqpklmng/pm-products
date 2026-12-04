import { useEffect, useState } from "react";
import { getDoc, query, where } from "firebase/firestore";
import { OWED_TYPES, type ConsignMove, type ConsignPayout } from "@pm/shared";
import { col, ref, useLive } from "./live";
import { useLiveQuery } from "./useQuery";

/** Moves in a dateKey range, for one consignor or all (null). */
export function useConsignMoves(consignorId: string | null, fromKey: string, toKey: string): ConsignMove[] {
  const tenant = useLive((s) => s.tenant);
  const by = consignorId ? [where("consignorId", "==", consignorId)] : [];
  return useLiveQuery<Omit<ConsignMove, "id">>(tenant ? query(col(tenant, "consignMoves"), ...by, where("dateKey", ">=", fromKey), where("dateKey", "<=", toKey)) : null, [tenant, consignorId, fromKey, toKey]).rows;
}

export function useConsignPayouts(consignorId: string | null, on = true): ConsignPayout[] {
  const tenant = useLive((s) => s.tenant);
  return useLiveQuery<Omit<ConsignPayout, "id">>(tenant && on ? (consignorId ? query(col(tenant, "consignPayouts"), where("consignorId", "==", consignorId)) : col(tenant, "consignPayouts")) : null, [tenant, consignorId, on]).rows;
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

/** Owed-type moves not in a final payout (payoutId null), all consignors, for owed totals, the payout sheet and the unmark check.
 * Bounded by unpaid lines: deliveries and pull-outs never get a payoutId, so they're filtered out. Index: payoutId + type. */
export function useOpenMoves(on = true): ConsignMove[] {
  const tenant = useLive((s) => s.tenant);
  return useLiveQuery<Omit<ConsignMove, "id">>(tenant && on ? query(col(tenant, "consignMoves"), where("payoutId", "==", null), where("type", "in", OWED_TYPES)) : null, [tenant, on]).rows;
}
