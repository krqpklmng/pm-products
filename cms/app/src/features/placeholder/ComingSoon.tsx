import { useParams } from "react-router";
import { ADMIN_TABS, POS_TABS } from "@pm/shared";
import { Icon } from "@pm/ui";

/** Which V2 phase brought each tab (all built; this screen now only shows for unknown tabs). */
const PHASE: Record<string, number> = {
  pos: 2, ord: 2, a_ord: 2, a_shift: 2, a_menu: 2, a_set: 2, a_staff: 2, a_perm: 2, a_audit: 2,
  acct: 3, a_acct: 3, a_mem: 3,
  op: 4, qu: 4, vc: 4, a_op: 4,
  bk: 5,
  inv: 6, a_inv: 6, a_dash: 6, a_an: 6, a_coach: 6, a_exp: 6, a_data: 6,
};

export function ComingSoon() {
  const { tab = "" } = useParams();
  const t = [...POS_TABS, ...ADMIN_TABS].find((x) => x[0] === tab);
  if (!t) return <p className="p-6 text-muted">This page doesn't exist. Pick a tab from the menu.</p>;
  return (
    <section className="grid h-full place-items-center p-6">
      <div className="max-w-sm text-center">
        <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-fill text-muted"><Icon name={t[2]} size={30} /></div>
        <h2 className="text-[22px] font-semibold tracking-tight">{t[1]} is being rebuilt</h2>
        <p className="mt-2 text-muted">It arrives in phase {PHASE[tab] ?? "—"} of PickleManage V2. Keep using V1 for {t[1].toLowerCase()} until then.</p>
      </div>
    </section>
  );
}
