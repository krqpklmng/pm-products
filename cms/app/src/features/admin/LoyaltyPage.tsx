import { useEffect, useState } from "react";
import { LOYALTY_MAX, LOYALTY_MAX_DAYS, loyaltyDays, loyaltyEvery } from "@pm/shared";
import { Banner, Button, Card, Field, toast } from "@pm/ui";
import { useLive } from "@/data/live";
import { saveSettings } from "@/data/writes";
import { useTabLevel } from "@/lib/useTab";
import { useModuleActive } from "@/lib/modules";
import { AdminPage, SectionTitle } from "./AdminPage";

export default function LoyaltyPage() {
  const ro = useTabLevel("a_loy") !== "edit";
  const accounts = useModuleActive("accounts"), openPlay = useModuleActive("openPlay");
  const settings = useLive((s) => s.settings);
  const [every, setEvery] = useState("");
  const [days, setDays] = useState("");
  const curEvery = loyaltyEvery(settings), curDays = loyaltyDays(settings);
  useEffect(() => { setEvery(String(curEvery)); setDays(String(curDays)); }, [curEvery, curDays]);
  const on = !!settings.loyaltyEnabled, n = Number(every), d = Number(days);
  const badN = !(n >= 1 && n <= LOYALTY_MAX), badD = days === "" || d > LOYALTY_MAX_DAYS;

  async function save(patch: Parameters<typeof saveSettings>[0], summary: string, done: string) {
    try { await saveSettings(patch, summary); toast(done); } catch (e) { toast(`Settings didn't save: ${(e as Error).message}`, "error"); }
  }
  return (
    <AdminPage readOnly={ro}>
      {!accounts || !openPlay ? <Banner kind="warn" icon="info">Loyalty Points needs {[!accounts ? "Accounts & Charge" : null, !openPlay ? "Open Play" : null].filter(Boolean).join(" and ")}. Contact PickleManage to add it.</Banner> : null}
      <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="min-w-0 flex-1 basis-60"><p className="text-lg font-semibold">Loyalty Points is {on ? "on" : "off"}</p><p className="text-sm text-muted">{on ? "Paid Open Plays earn stamps on the player's account." : "When on, paid Open Plays earn stamps. Stamps already earned are kept while off."}</p></div>
        {ro ? null : <Button variant={on ? "tinted" : "primary"} onClick={() => void save({ loyaltyEnabled: !on }, `loyalty points turned ${on ? "off" : "on"}`, on ? "Loyalty Points turned off" : "Loyalty Points turned on")}>{on ? "Turn off" : "Turn on"}</Button>}
      </Card>
      <section>
        <SectionTitle>Free voucher</SectionTitle>
        <Card className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Open Plays per free voucher" inputMode="numeric" value={every} onChange={(e) => setEvery(e.target.value.replace(/\D/g, ""))} disabled={ro} error={every && badN ? `Enter 1 to ${LOYALTY_MAX}.` : undefined} hint="A change also applies to stamps already earned." />
          <Field label="Voucher expires after (days)" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} disabled={ro} error={days && badD ? `Enter 0 to ${LOYALTY_MAX_DAYS}.` : undefined} hint="0 means it never expires." />
          <p className="text-sm text-muted sm:col-span-2">Open Plays paid by cash, GCash / Maya or account credit count. Settle later counts once fully paid. Free passes and vouchers don't count.</p>
          {ro ? null : <div className="flex justify-end sm:col-span-2"><Button disabled={badN || badD} onClick={() => void save({ loyaltyEvery: n, loyaltyVoucherDays: d }, `loyalty settings updated: 1 voucher every ${n} Open Plays, expires after ${d} days`, "Settings saved")}>Save settings</Button></div>}
        </Card>
      </section>
    </AdminPage>
  );
}
