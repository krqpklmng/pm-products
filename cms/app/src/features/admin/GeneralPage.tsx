import { useEffect, useState } from "react";
import { courtCount, dateKey, isManager } from "@pm/shared";
import { Button, Card, Field, Icon, Select, toast } from "@pm/ui";
import { DEFAULT_PRESETS, quickCash, ref, useLive, type DiscountPreset } from "@/data/live";
import { startBookings, syncPublic } from "@/data/bookings";
import { generatePin, saveSettings } from "@/data/writes";
import { useLiveDoc } from "@/data/useQuery";
import { useLedgerAccounts } from "@/data/ledger";
import { useModuleActive } from "@/lib/modules";
import { useSession } from "@/stores/session";
import { useTabLevel } from "@/lib/useTab";
import { fromCentavos, toCentavos } from "@/lib/money";
import { AdminPage, SectionTitle } from "./AdminPage";
import { BookingPageSettings } from "./BookingPageSettings";
import { JoinPageSettings } from "./JoinPageSettings";

/** Shrinks an uploaded QR image to a small PNG data URL so it can live in settings (no Storage needed). */
async function qrDataUrl(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const s = Math.min(1, 480 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement("canvas"), { width: Math.round(img.width * s), height: Math.round(img.height * s) });
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

export default function GeneralPage() {
  const level = useTabLevel("a_set");
  const ro = level !== "edit";
  const settings = useLive((s) => s.settings);
  const limit = useSession((s) => s.claims?.lim?.courts) || 0; // 0 = no license limit
  const shown = String(courtCount(settings, limit));
  const tenant = useLive((s) => s.tenant);
  const role = useSession((s) => s.claims?.r ?? "");
  useEffect(() => { if (tenant) startBookings(tenant); }, [tenant]); // syncPublic compares with the published settings
  const [courts, setCourts] = useState<string | null>(null); // null = not edited
  const [venue, setVenue] = useState("");
  const [footer, setFooter] = useState("");
  const [quick, setQuick] = useState("");
  const [qr, setQr] = useState<string | undefined>();
  const [gcName, setGcName] = useState("");
  const [gcNo, setGcNo] = useState("");
  const [pre, setPre] = useState<DiscountPreset[]>([]);
  const [cardOn, setCardOn] = useState(false), [cardAcct, setCardAcct] = useState(""), [askCust, setAskCust] = useState(false);
  const ledgerOn = useModuleActive("ledger"), ledgerAccts = useLedgerAccounts();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setVenue(settings.venueName ?? ""); setFooter(settings.receiptFooter ?? ""); setQr(settings.gcashQrUrl); setGcName(settings.gcashName ?? ""); setGcNo(settings.gcashNumber ?? "");
    setCardOn(!!settings.cardEnabled); setCardAcct(settings.cardAccountId ?? ""); setAskCust(!!settings.askCustomer);
    setQuick(quickCash(settings).map((c) => c / 100).join(", ")); setPre(settings.discountPresets ?? DEFAULT_PRESETS);
  }, [settings]);

  async function save() {
    const amounts = quick.split(/[,\s]+/).map(toCentavos).filter((v) => v > 0).sort((a, b) => a - b);
    const bad = pre.find((p) => !p.label.trim() || !(p.value > 0) || (p.type === "percent" && p.value > 100));
    if (bad) return toast("Each discount needs a name and a value (percent up to 100).", "error");
    const n = courts == null ? null : Number(courts);
    if (n != null && (n < 1 || (limit && n > limit))) return toast(limit ? `Number of courts must be 1 to ${limit}.` : "Enter at least 1 court.", "error");
    setBusy(true);
    try {
      await saveSettings({ ...(n == null ? {} : { courtCount: n }), venueName: venue.trim(), receiptFooter: footer.trim(), quickCashAmounts: amounts, gcashQrUrl: qr || undefined, gcashName: gcName.trim(), gcashNumber: gcNo.trim(), discountPresets: pre.map((p) => ({ ...p, label: p.label.trim() })), cardEnabled: cardOn, cardAccountId: cardAcct || null, askCustomer: askCust }, "general settings updated");
      setCourts(null);
      syncPublic(); // the online booking page shows the new court count
      toast("Settings saved");
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  const setP = (i: number, p: Partial<DiscountPreset>) => setPre(pre.map((x, k) => (k === i ? { ...x, ...p } : x)));

  return (
    <AdminPage readOnly={ro}>
      <DailyPin />
      <section>
        <SectionTitle>Courts</SectionTitle>
        <Card className="p-5">
          <Field label="Number of courts" inputMode="numeric" value={courts ?? shown} onChange={(e) => setCourts(e.target.value.replace(/\D/g, "").slice(0, 2))} disabled={ro}
            hint={limit ? `Your plan allows up to ${limit}. Contact PickleManage to add more.` : undefined} />
        </Card>
      </section>
      <BookingPageSettings readOnly={ro || !isManager(role)} />
      <JoinPageSettings readOnly={ro || !isManager(role)} />
      <section>
        <SectionTitle>Receipt and payments</SectionTitle>
        <Card className="space-y-4 p-5">
          <Field label="Venue name on receipts" value={venue} onChange={(e) => setVenue(e.target.value)} disabled={ro} />
          <Field label="Receipt footer" value={footer} onChange={(e) => setFooter(e.target.value)} disabled={ro} placeholder="Thank you!" />
          <Field label="Quick cash buttons (₱)" value={quick} onChange={(e) => setQuick(e.target.value)} disabled={ro} hint="Separate amounts with commas, e.g. 100, 200, 500, 1000" />
          <label className="flex min-h-11 items-start gap-2.5"><input type="checkbox" disabled={ro} className="mt-0.5 size-5 accent-[var(--color-accent)]" checked={cardOn} onChange={(e) => setCardOn(e.target.checked)} />
            <span>Accept card<span className="block text-sm text-muted">Adds Card to the payment methods. Staff enter the approval code from the terminal.</span></span></label>
          {cardOn && ledgerOn ? <Select label="Card payments go to" value={cardAcct} disabled={ro} onChange={(e) => setCardAcct(e.target.value)}>
            <option value="">Not tracked in the Ledger</option>{ledgerAccts.filter((a) => a.active !== false && a.type !== "drawer" && a.type !== "petty").map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select> : null}
          <label className="flex min-h-11 items-start gap-2.5"><input type="checkbox" disabled={ro} className="mt-0.5 size-5 accent-[var(--color-accent)]" checked={askCust} onChange={(e) => setAskCust(e.target.checked)} />
            <span>Ask for a customer at checkout<span className="block text-sm text-muted">Shows the name or phone field open, so more sales count toward customer analytics. It stays optional.</span></span></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="GCash account name" value={gcName} onChange={(e) => setGcName(e.target.value)} disabled={ro} hint="Customers see this when they pay online." />
            <Field label="GCash number" inputMode="tel" value={gcNo} onChange={(e) => setGcNo(e.target.value)} disabled={ro} placeholder="0917 123 4567" />
          </div>
          <div>
            <p className="text-sm font-medium text-muted">GCash / Maya QR code</p>
            <p className="mb-1.5 text-[13px] text-muted">Shown on your online booking page.</p>
            <div className="flex items-center gap-4">
              {qr ? <img src={qr} alt="QR code customers scan" className="size-28 rounded-[var(--radius-field)] border border-line object-contain" /> : <div className="grid size-28 place-items-center rounded-[var(--radius-field)] bg-fill text-muted"><Icon name="qr_code_2" size={36} /></div>}
              {ro ? null : (
                <div className="flex flex-col gap-2">
                  <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-btn)] bg-accent-soft px-4 font-semibold text-accent">
                    <Icon name="upload" />{qr ? "Replace image" : "Upload image"}
                    <input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setQr(await qrDataUrl(f)); }} />
                  </label>
                  {qr ? <button className="text-left text-sm font-semibold text-danger" onClick={() => setQr(undefined)}>Remove</button> : null}
                </div>
              )}
            </div>
          </div>
        </Card>
      </section>
      <section>
        <SectionTitle action={ro ? null : <Button variant="tinted" onClick={() => setPre([...pre, { id: crypto.randomUUID().slice(0, 6), label: "", type: "percent", value: 10, active: true }])}><Icon name="add" />Add discount</Button>}>Discounts</SectionTitle>
        <Card className="divide-y divide-border">
          {pre.map((p, i) => (
            <div key={p.id} className="grid items-end gap-3 p-4 sm:grid-cols-[1fr_140px_120px_auto]">
              <Field label="Name" value={p.label} onChange={(e) => setP(i, { label: e.target.value })} disabled={ro} />
              <Select label="Type" value={p.type} onChange={(e) => setP(i, { type: e.target.value as DiscountPreset["type"], value: 0 })} disabled={ro}><option value="percent">Percent</option><option value="fixed">Fixed amount</option></Select>
              <Field label={p.type === "percent" ? "Percent" : "Amount (₱)"} inputMode="decimal" value={p.type === "percent" ? String(p.value || "") : p.value ? fromCentavos(p.value) : ""} disabled={ro}
                onChange={(e) => setP(i, { value: p.type === "percent" ? Math.min(100, Number(e.target.value.replace(/[^\d.]/g, "")) || 0) : toCentavos(e.target.value) || 0 })} />
              <div className="flex items-center gap-1 pb-1">
                <label className="flex min-h-11 items-center gap-2 px-2 text-sm"><input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={p.active} disabled={ro} onChange={(e) => setP(i, { active: e.target.checked })} />On</label>
                {ro ? null : <button title="Delete discount" aria-label={`Delete ${p.label || "discount"}`} onClick={() => setPre(pre.filter((_, k) => k !== i))} className="grid size-11 place-items-center rounded-full text-muted hover:bg-fill"><Icon name="delete" /></button>}
              </div>
            </div>
          ))}
          {pre.length === 0 ? <p className="p-4 text-muted">No discounts. Add one, like Senior/PWD 20%.</p> : null}
        </Card>
      </section>
      {ro ? null : <div className="flex justify-end"><Button busy={busy} onClick={() => void save()}>Save settings</Button></div>}
    </AdminPage>
  );
}

/** Admins make one PIN a day; staff use it for voids and price changes. */
function DailyPin() {
  const role = useSession((s) => s.claims?.r ?? "");
  const tenant = useSession((s) => s.claims?.t ?? "");
  const pinDoc = useLive((s) => s.pin);
  const secret = useLiveDoc<{ dateKey: string; pin: string }>(isManager(role) && tenant ? ref(tenant, "secrets", "dailyPin") : null, [role, tenant]);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const today = dateKey();
  const has = pinDoc?.dateKey === today;
  if (!isManager(role)) return null;
  return (
    <section>
      <SectionTitle>Today's PIN</SectionTitle>
      <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          {has && secret.data?.dateKey === today ? (
            <p className="text-[34px] font-semibold tracking-[0.2em] num">{show ? secret.data.pin : "••••••"}</p>
          ) : <p className="text-lg font-semibold">{has ? "Made today" : "No PIN yet today"}</p>}
          <p className="text-sm text-muted">Staff need it to void orders and change prices. A new PIN is needed every day.</p>
        </div>
        <div className="flex gap-2">
          {has && secret.data?.dateKey === today ? <Button variant="tinted" onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</Button> : null}
          <Button busy={busy} variant={has ? "tinted" : "primary"} onClick={async () => {
            if (has && !confirm("Make a new PIN? Today's old PIN stops working.")) return;
            setBusy(true);
            try { await generatePin(); setShow(true); toast("New PIN ready"); } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
          }}>{has ? "Make a new PIN" : "Make today's PIN"}</Button>
        </div>
      </Card>
    </section>
  );
}
