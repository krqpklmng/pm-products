import { useEffect, useState } from "react";
import { getDocs, query, where } from "firebase/firestore";
import { compareRanges, isoPlus, loadSpan, sumRange, todayISO, type MonthSummary, type Range, type RangeTotals } from "@pm/shared";
import { col, useLive } from "./live";
import { loadMonths } from "./reports";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface OwnerData {
  r: Range; cmp: { before: Range; lastYear: Range }; span: Range; months: Record<string, MonthSummary>;
  t: RangeTotals; before: RangeTotals; /** null when last year has no sales (venue not open yet). */ lastYear: RangeTotals | null;
  /** The last 30 days of orders, for the Store card. */ orders30: any[];
}
const dk = (d: string) => d.replaceAll("-", "");

/** Everything the Business Owner tab shows for one range. `tick` reloads (Try again, Rebuild). */
export function useOwnerData(r: Range, tick: number): { data: OwnerData | null; left: number | null; error: string | null } {
  const tenant = useLive((s) => s.tenant);
  const [s, setS] = useState<{ data: OwnerData | null; left: number | null; error: string | null }>({ data: null, left: null, error: null });
  useEffect(() => {
    if (!tenant) return;
    let live = true;
    setS({ data: null, left: null, error: null });
    const today = todayISO(), cmp = compareRanges(r), span = loadSpan(r);
    const orders30 = getDocs(query(col(tenant, "orders"), where("dateKey", ">=", dk(isoPlus(today, -29))), where("dateKey", "<=", dk(today)))).then((q) => q.docs.map((d) => ({ ...d.data(), id: d.id })));
    Promise.all([loadMonths(tenant, span.from, r.to, (n) => { if (live) setS((x) => ({ ...x, left: n })); }), orders30])
      .then(([months, o30]) => {
        if (!live) return;
        const t = sumRange(months, r, today), before = sumRange(months, cmp.before, today);
        let lastYear: RangeTotals | null = null;
        try { const ly = sumRange(months, cmp.lastYear, today); lastYear = ly.orders ? ly : null; } catch { lastYear = null; }
        setS({ data: { r, cmp, span, months, t, before, lastYear, orders30: o30 }, left: 0, error: null });
      })
      .catch((e: Error) => { if (live) setS({ data: null, left: null, error: e.message }); });
    return () => { live = false; };
  }, [tenant, r.from, r.to, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  return s;
}
