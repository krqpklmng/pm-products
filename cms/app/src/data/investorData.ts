import { orderBy, query } from "firebase/firestore";
import type { Asset, Investor, Loan } from "@pm/shared";
import { useSession } from "@/stores/session";
import { col, ref, useLive } from "./live";
import { useLiveDoc, useLiveQuery } from "./useQuery";
import type { Capital, Goals, Payout, Tax } from "./investorWrites";

/** Everything the Investors tab shows. Who-owns-what lists load only for the owner, or admins the owner allows. */
export function useInvestorData() {
  const tenant = useLive((s) => s.tenant), role = useSession((s) => s.claims?.r ?? ""), adminsSee = useLive((s) => s.settings.investorAdmins === true);
  const seesOwners = ["owner", "superadmin"].includes(role) || adminsSee, t = tenant ?? "", own = !!tenant && seesOwners;
  const investors = useLiveQuery<Omit<Investor, "id">>(own ? query(col(t, "investors"), orderBy("name")) : null, [t, own]);
  const capital = useLiveQuery<Omit<Capital, "id">>(own ? query(col(t, "capital"), orderBy("date", "desc")) : null, [t, own]);
  const payouts = useLiveQuery<Omit<Payout, "id">>(own ? query(col(t, "payouts"), orderBy("date", "desc")) : null, [t, own]);
  const assets = useLiveQuery<Omit<Asset, "id">>(tenant ? query(col(t, "assets"), orderBy("boughtOn", "desc")) : null, [t]);
  const loans = useLiveQuery<Omit<Loan, "id">>(tenant ? query(col(t, "loans"), orderBy("startOn", "desc")) : null, [t]);
  const taxes = useLiveQuery<Omit<Tax, "id">>(tenant ? query(col(t, "taxes"), orderBy("month", "desc")) : null, [t]);
  const goals = useLiveDoc<Goals>(tenant ? ref(t, "settings", "goals") : null, [t]);
  const all = [investors, capital, payouts, assets, loans, taxes];
  return {
    investors: investors.rows as Investor[], capital: capital.rows as Capital[], payouts: payouts.rows as Payout[],
    assets: assets.rows as Asset[], loans: loans.rows as Loan[], taxes: taxes.rows as Tax[], goals: goals.data ?? {},
    seesOwners, error: all.find((x) => x.error)?.error ?? null,
    /** Per list, so one slow or empty list never holds up the others. */
    loading: { investors: investors.loading, capital: capital.loading, payouts: payouts.loading, assets: assets.loading, loans: loans.loading, taxes: taxes.loading, goals: goals.loading },
  };
}
