import { useEffect, useState } from "react";
import { doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { MEM_CAT, peso, priceChanged } from "@pm/shared";
import { Banner, Button, Card, Field, Icon, Segmented, Sheet, toast } from "@pm/ui";
import { db } from "@/firebase/init";
import { col, ref, useLive } from "@/data/live";
import { audit, saveSettings } from "@/data/writes";
import { useLiveQuery } from "@/data/useQuery";
import { logPrice } from "@/data/priceLog";
import { useTabLevel } from "@/lib/useTab";
import { useModuleActive } from "@/lib/modules";
import { fromCentavos, toCentavos } from "@/lib/money";
import { AdminPage, SectionTitle } from "./AdminPage";

interface Plan { id: string; name: string; lengthN: number; lengthUnit: "months" | "days"; price: number; active: boolean; sort?: number; productId?: string }

export default function MembershipPage() {
  const ro = useTabLevel("a_mem") !== "edit";
  const licensed = useModuleActive("membership");
  const { tenant, settings, categories } = useLive();
  const plans = useLiveQuery<Omit<Plan, "id">>(tenant ? col(tenant, "membershipPlans") : null, [tenant]);
  const [edit, setEdit] = useState<Plan | "new" | null>(null);
  const [prefix, setPrefix] = useState("");
  const [grace, setGrace] = useState("");
  const [soon, setSoon] = useState("");
  const [limit, setLimit] = useState("");
  useEffect(() => { setPrefix(settings.memberIdPrefix ?? "PM-"); setGrace(String(settings.memberGraceDays ?? 3)); setSoon(String(settings.memberExpiringDays ?? 7)); setLimit(fromCentavos(settings.defaultCreditLimit ?? 200000)); }, [settings]);
  if (!licensed) return <AdminPage><Banner kind="info" icon="card_membership">Membership isn't in your plan. Contact PickleManage to add it.</Banner></AdminPage>;
  const on = !!settings.membershipEnabled;
  const list = [...plans.rows].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name));

  return (
    <AdminPage readOnly={ro}>
      <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div><p className="text-lg font-semibold">Membership is {on ? "on" : "off"}</p><p className="text-sm text-muted">When on, plans can be sold on the POS and members get member prices.</p></div>
        {ro ? null : <Button variant={on ? "tinted" : "primary"} onClick={async () => { await saveSettings({ membershipEnabled: !on }, `membership turned ${on ? "off" : "on"}`); toast(on ? "Membership turned off" : "Membership turned on"); }}>{on ? "Turn off" : "Turn on"}</Button>}
      </Card>
      <section>
        <SectionTitle action={ro ? null : <Button variant="tinted" onClick={() => setEdit("new")}><Icon name="add" />New plan</Button>}>Plans</SectionTitle>
        <Card className="divide-y divide-border overflow-hidden">
          {list.map((p) => (
            <button key={p.id} onClick={() => setEdit(p)} className={`flex min-h-[56px] w-full items-center gap-3 px-4 text-left hover:bg-bg ${p.active === false ? "opacity-55" : ""}`}>
              <div className="flex-1"><p className="font-medium">{p.name}</p><p className="text-sm text-muted">{p.lengthN} {p.lengthUnit === "days" ? "days" : p.lengthN === 1 ? "month" : "months"}{p.active === false ? ", paused" : ""}</p></div>
              <span className="font-medium num">{peso(p.price)}</span><Icon name="chevron_right" className="text-muted" />
            </button>
          ))}
          {!list.length ? <p className="p-4 text-muted">No plans yet. Add Monthly, Quarterly or Yearly.</p> : null}
        </Card>
        <p className="mt-2 text-sm text-muted">Set member prices on each item in Settings, Menu. Blank means the regular price; 0 means free.</p>
      </section>
      <section>
        <SectionTitle>Member and account settings</SectionTitle>
        <Card className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Member ID prefix" value={prefix} onChange={(e) => setPrefix(e.target.value.slice(0, 8))} disabled={ro} hint="IDs already given keep their prefix." />
          <Field label="Grace period (days)" inputMode="numeric" value={grace} onChange={(e) => setGrace(e.target.value.replace(/\D/g, ""))} disabled={ro} hint="Member prices still apply this many days after expiry." />
          <Field label="Expiring soon (days)" inputMode="numeric" value={soon} onChange={(e) => setSoon(e.target.value.replace(/\D/g, ""))} disabled={ro} />
          <Field label="Credit limit for new accounts (₱)" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} disabled={ro} />
          {ro ? null : <div className="sm:col-span-2 flex justify-end"><Button onClick={async () => {
            await saveSettings({ memberIdPrefix: prefix, memberGraceDays: Math.min(60, Number(grace) || 0), memberExpiringDays: Math.max(1, Math.min(60, Number(soon) || 7)), defaultCreditLimit: Math.max(0, toCentavos(limit) || 0) }, "member and account settings updated");
            toast("Settings saved");
          }}>Save settings</Button></div>}
        </Card>
      </section>
      {edit ? <PlanSheet plan={edit === "new" ? null : edit} ro={ro} tenant={tenant!} hasCat={categories.some((c) => c.id === MEM_CAT)} taken={list.map((p) => p.name.toLowerCase())} onClose={() => setEdit(null)} /> : null}
    </AdminPage>
  );
}

function PlanSheet({ plan, ro, tenant, hasCat, taken, onClose }: { plan: Plan | null; ro: boolean; tenant: string; hasCat: boolean; taken: string[]; onClose: () => void }) {
  const [name, setName] = useState(plan?.name ?? "");
  const [n, setN] = useState(String(plan?.lengthN ?? 1));
  const [unit, setUnit] = useState<"months" | "days">(plan?.lengthUnit ?? "months");
  const [price, setPrice] = useState(plan ? fromCentavos(plan.price) : "");
  const [active, setActive] = useState(plan?.active !== false);
  const dup = taken.includes(name.trim().toLowerCase()) && name.trim().toLowerCase() !== plan?.name.toLowerCase();
  const len = Number(n), c = toCentavos(price);
  async function save() {
    const x = plan ? ref(tenant, "membershipPlans", plan.id) : doc(col(tenant, "membershipPlans")), pid = `mplan_${x.id}`, b = writeBatch(db);
    const d = { name: name.trim(), lengthN: len, lengthUnit: unit, price: c, active };
    if (!hasCat) b.set(ref(tenant, "categories", MEM_CAT), { name: "Membership", icon: "card_membership", sortOrder: 99, active: true, createdAt: serverTimestamp() });
    b.set(x, { ...d, productId: pid, updatedAt: serverTimestamp(), ...(plan ? {} : { createdAt: serverTimestamp() }) }, { merge: true });
    // the plan's Point of Sale item (V1 shape)
    b.set(ref(tenant, "products", pid), { name: d.name, categoryId: MEM_CAT, price: c, type: "item", modifierGroupIds: [], trackStock: false, lowStockThreshold: null, favorite: false, available: active, active,
      searchKeywords: [...d.name.toLowerCase().split(/\s+/), "membership", "member"], membershipPlanId: x.id, memLenN: len, memLenU: unit, memberPrice: null, stockQty: null, updatedAt: serverTimestamp(), ...(plan ? {} : { imageUrl: "", sold: false, createdAt: serverTimestamp() }) }, { merge: true });
    audit(b, `membership plan ${plan ? "edited" : "created"}: ${d.name}`, null, "menu", "membershipPlan", x.id);
    await b.commit();
    if (priceChanged(plan ?? null, c)) logPrice({ productId: pid, name: d.name, categoryId: MEM_CAT, from: plan!.price, to: c });
    toast("Plan saved"); onClose();
  }
  return (
    <Sheet open onClose={onClose} title={plan ? "Edit plan" : "New plan"} footer={ro ? <Button onClick={onClose}>Close</Button> : <><Button variant="plain" onClick={onClose}>Cancel</Button><Button disabled={!name.trim() || dup || !(len >= 1 && len <= 730) || !(c >= 0)} onClick={() => void save()}>Save plan</Button></>}>
      <fieldset disabled={ro} className="space-y-4">
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Monthly, Quarterly, Yearly…" error={dup ? "A plan with that name exists." : undefined} />
        <div className="grid grid-cols-2 gap-4"><Field label="Length" inputMode="numeric" value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, ""))} /><div><p className="mb-1.5 text-sm font-medium text-muted">In</p><Segmented label="Unit" value={unit} onChange={setUnit} options={[["months", "Months"], ["days", "Days"]]} /></div></div>
        <Field label="Price (₱)" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        <label className="flex min-h-11 items-center gap-2.5"><input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={active} onChange={(e) => setActive(e.target.checked)} />On sale (paused plans can't be sold; current members aren't affected)</label>
      </fieldset>
    </Sheet>
  );
}
