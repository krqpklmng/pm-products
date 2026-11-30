import { useSearchParams } from "react-router";
import { Banner, Icon } from "@pm/ui";
import { useInvestorData } from "@/data/investorData";
import { OwnersSection } from "./OwnersSection";
import { AssetsSection, GoalsSection, LoansSection, TaxesSection, VenueSection } from "./CostsSections";
import { useLive } from "@/data/live";
import { useTabLevel } from "@/lib/useTab";
import { useSession } from "@/stores/session";

export type SectionKey = "owners" | "assets" | "loans" | "taxes" | "goals" | "venue";
const SECTIONS: [SectionKey, string, string][] = [
  ["owners", "Investors and payouts", "group"],
  ["assets", "Assets", "construction"],
  ["loans", "Loans", "account_balance"],
  ["taxes", "Taxes", "receipt"],
  ["goals", "Goals", "flag"],
  ["venue", "Venue facts", "storefront"],
];

/** Investors: who put money in, what was bought, what is owed, and the goals Analytics measures against. */
export default function InvestorsPage() {
  const edit = useTabLevel("a_invr") === "edit";
  const role = useSession((s) => s.claims?.r ?? ""), adminsSee = useLive((s) => s.settings.investorAdmins === true);
  const seesOwners = ["owner", "superadmin"].includes(role) || adminsSee;
  const list = SECTIONS.filter(([k]) => k !== "owners" || seesOwners);
  const [q, setQ] = useSearchParams(), want = q.get("s") as SectionKey | null;
  const cur = list.find(([k]) => k === want)?.[0] ?? list[0]![0];
  const go = (k: SectionKey) => setQ((p) => { p.set("s", k); return p; }, { replace: true });
  const label = list.find(([k]) => k === cur)![1];
  return (
    <div className="mx-auto max-w-6xl px-5 py-5 md:grid md:grid-cols-[220px_minmax(0,1fr)] md:gap-6">
      <nav aria-label="Investor sections" className="-mx-5 mb-4 flex gap-1.5 overflow-x-auto px-5 md:mx-0 md:mb-0 md:flex-col md:overflow-visible md:px-0">
        {list.map(([k, l, ic]) => (
          <button key={k} onClick={() => go(k)} aria-current={cur === k ? "page" : undefined}
            className={`flex min-h-11 shrink-0 items-center gap-2 rounded-[var(--radius-field)] px-3.5 text-[15px] font-medium md:w-full ${cur === k ? "bg-ink text-white md:bg-fill md:text-ink" : "bg-fill text-muted md:bg-transparent"}`}>
            <Icon name={ic} size={20} />{l}
          </button>
        ))}
      </nav>
      <section aria-label={label} className="min-w-0">
        <h1 className="mb-4 text-[22px] font-bold tracking-tight">{label}</h1>
        <Section k={cur} edit={edit} />
      </section>
    </div>
  );
}

function Section({ k, edit }: { k: SectionKey; edit: boolean }) {
  const data = useInvestorData();
  if (data.error) return <Banner kind="warn" icon="cloud_off">This can't be read: {data.error}. If this is new, the Firestore rules may need to be updated.</Banner>;
  const L = data.loading, wait = { owners: L.investors || L.capital || L.payouts, assets: L.assets, loans: L.loans, taxes: L.taxes, goals: L.goals, venue: L.assets }[k];
  if (wait) return <p className="text-muted">Loading…</p>;
  if (k === "owners") return <OwnersSection data={data} edit={edit} />;
  if (k === "assets") return <AssetsSection data={data} edit={edit} />;
  if (k === "loans") return <LoansSection data={data} edit={edit} />;
  if (k === "taxes") return <TaxesSection data={data} edit={edit} />;
  if (k === "goals") return <GoalsSection data={data} edit={edit} />;
  return <VenueSection data={data} edit={edit} />;
}
