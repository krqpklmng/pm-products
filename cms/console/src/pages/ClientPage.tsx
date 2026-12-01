import { useState } from "react";
import { Link, useParams } from "react-router";
import { addModule, assignPackage, moduleState, removeModule, renew, type Client, type Limits, type ModuleSource, type Package, type Payment, type Product, type Subscription } from "@pm/shared";
import { Button, Card, Field, Icon, Segmented, Select, Sheet, toast } from "@pm/ui";
import { APP_URL } from "../env";
import { Chip, Page } from "../components/Layout";
import { api } from "../lib/api";
import { applyLicense, markFirstLogin, q, recordPayment, saveClient, saveSubscription, useCollection, useDocument } from "../lib/data";
import { addDays, dayFromExpiry, daysLeft, expiryFromDay, fmtDate, fmtDay, fromIsoDay, todayIso } from "../lib/helpers";

type ClientDoc = Client & { logins?: Record<string, { username: string; at: number }> };
const DAY = 86_400_000;

function report(r: { staffUpdated: number } | { error: string }, what: string) {
  if ("error" in r) toast(`${what} saved, but not applied to the app yet: ${r.error}`, "error");
  else toast(`${what}. Applied to ${r.staffUpdated} staff ${r.staffUpdated === 1 ? "login" : "logins"}.`);
}

export function ClientPage() {
  const { id = "" } = useParams();
  const client = useDocument<ClientDoc>(`clients/${id}`);
  const products = useCollection<Product>(q.products());
  if (client.loading) return <Page title=" "><p className="text-muted">Loading…</p></Page>;
  if (!client.data) return <Page title="Client not found"><Link to="/clients" className="text-accent">Back to clients</Link></Page>;
  const c = { ...client.data, id };

  return (
    <Page title={c.name} actions={<StatusSwitch client={c} productIds={products.rows.map((p) => p.id)} />}>
      <p className="-mt-4 mb-6 text-muted">Venue code <span className="font-semibold text-ink">{c.slug}</span>{APP_URL ? <>, staff sign in at <a className="text-link" href={`${APP_URL}/${c.slug}/login`} target="_blank" rel="noreferrer">{APP_URL.replace(/^https?:\/\//, "")}/{c.slug}/login</a></> : null}</p>
      <div className="space-y-6">
        {products.rows.length === 0 ? <Card className="p-5 text-muted">Add a product in Products & modules first.</Card> : null}
        {products.rows.filter((p) => p.active).map((p) => <ProductCard key={p.id} client={c} product={p} />)}
        <Payments client={c} products={products.rows} />
        <ContactCard client={c} />
      </div>
    </Page>
  );
}

function StatusSwitch({ client, productIds }: { client: ClientDoc; productIds: string[] }) {
  const [busy, setBusy] = useState(false);
  async function set(status: Client["status"]) {
    if (status === client.status) return;
    if (status === "suspended" && !confirm(`Suspend ${client.name}? Every module becomes read-only for their staff until you reactivate.`)) return;
    setBusy(true);
    const { logins: _l, ...rest } = client;
    await saveClient({ ...rest, status });
    for (const pid of productIds) { const r = await applyLicense(client.id, pid); if ("error" in r && !/no subscription/.test(r.error)) toast(r.error, "error"); }
    toast(status === "suspended" ? `${client.name} suspended` : `${client.name} reactivated`);
    setBusy(false);
  }
  return <div aria-busy={busy}><Segmented label="Client status" value={client.status} onChange={(v) => void set(v)} options={[["active", "Active"], ["suspended", "Suspended"]]} /></div>;
}

function ProductCard({ client, product }: { client: ClientDoc; product: Product }) {
  const sub = useDocument<Subscription>(`clients/${client.id}/subscriptions/${product.id}`);
  const pkgs = useCollection<Package>(q.packages());
  const [sheet, setSheet] = useState<null | "assign" | "add" | "renew" | "login" | "limits">(null);
  const [renewIds, setRenewIds] = useState<string[]>([]);
  const s = sub.data;
  const modName = (id: string) => product.modules.find((m) => m.id === id)?.name ?? id;
  const now = Date.now();
  const save = async (after: Subscription, action: string, label: string) => report(await saveSubscription(client.id, s, after, action), label);
  const login = client.logins?.[product.id];

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="text-lg font-semibold">{product.name}</h2>
          <p className="text-sm text-muted">{s ? `${s.packageName ?? "Custom"} package, version ${s.version}` : "No package assigned"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {s ? <Segmented label="Subscription status" value={s.status} onChange={(v) => void save({ ...s, status: v, version: s.version + 1 }, "subscription.status", v === "trial" ? "Marked as trial" : v === "active" ? "Marked as active" : "Subscription suspended")} options={[["trial", "Trial"], ["active", "Active"], ["suspended", "Suspended"]]} /> : null}
          <Button variant={s ? "tinted" : "primary"} onClick={() => setSheet("assign")}>{s ? "Change package" : "Assign a package"}</Button>
        </div>
      </div>

      {s ? (
        <>
          <ul className="divide-y divide-border">
            {Object.entries(s.modules).sort(([a], [b]) => product.modules.findIndex((m) => m.id === a) - product.modules.findIndex((m) => m.id === b)).map(([mid, g]) => {
              const st = moduleState({ ...s, status: client.status === "suspended" ? "suspended" : s.status }, mid, now);
              const left = daysLeft(g.expiresAt, now);
              return (
                <li key={mid} className="flex min-h-[56px] items-center gap-3 px-5 py-2.5">
                  <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
                    <div className="min-w-0 sm:flex-1">
                      <p className="font-medium">{modName(mid)}</p>
                      <p className="text-sm text-muted">{g.source === "package" ? "From package" : g.source === "free" ? "Free" : "Add-on"}{g.note ? `, ${g.note}` : ""}</p>
                    </div>
                    <p className={`text-sm ${st === "readonly" ? "text-danger" : left <= 7 ? "text-[#9A3412]" : "text-muted"}`}>
                      {st === "readonly" && left <= 0 ? `Expired ${fmtDay(g.expiresAt)}` : st === "readonly" ? "Read-only (suspended)" : `Until ${fmtDay(g.expiresAt)}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button title="Renew" aria-label={`Renew ${modName(mid)}`} onClick={() => { setRenewIds([mid]); setSheet("renew"); }} className="grid size-11 place-items-center rounded-full bg-accent-soft text-accent"><Icon name="update" /></button>
                    <button title="Remove" aria-label={`Remove ${modName(mid)}`} onClick={() => { if (confirm(`Remove ${modName(mid)} from ${client.name}? Their staff lose access to it right away.`)) void save(removeModule(s, mid), "module.remove", `${modName(mid)} removed`); }} className="grid size-11 place-items-center rounded-full bg-fill text-muted"><Icon name="remove" /></button>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line bg-bg/60 px-5 py-3 text-sm">
            <span>Staff <b className="num">{s.limits.staff}</b></span>
            <span>Courts <b className="num">{s.limits.courts}</b></span>
            <span>Devices at once <b className="num">{s.limits.devices}</b></span>
            <span>Coaches <b className="num">{s.limits.coaches ?? 3}</b></span>
            <button className="font-semibold text-accent" onClick={() => setSheet("limits")}>Edit limits</button>
            <span className="flex-1" />
            <Button variant="tinted" onClick={() => setSheet("add")}><Icon name="add" />Add module</Button>
            <Button variant="tinted" onClick={() => { setRenewIds(Object.entries(s.modules).filter(([, g]) => g.source === "package").map(([k]) => k)); setSheet("renew"); }}>Renew package</Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm">
            {login ? <p className="text-muted">First login <b className="text-ink">{login.username}</b> created {fmtDate(login.at)}.</p> : <p className="text-muted">No staff login yet. Create the venue owner's first login.</p>}
            <div className="flex gap-2">
              {login ? null : <Button onClick={() => setSheet("login")}>Create first login</Button>}
              <Button variant="plain" onClick={async () => report(await applyLicense(client.id, product.id), "License re-sent")}>Re-send to app</Button>
            </div>
          </div>
        </>
      ) : null}

      <AssignSheet open={sheet === "assign"} onClose={() => setSheet(null)} packages={pkgs.rows.filter((p) => p.productId === product.id && p.active)} current={s}
        onSave={async (after, pay) => { await save(after, s ? "package.change" : "package.assign", `${after.packageName} assigned`); if (pay) await recordPayment(client.id, pay); }} productId={product.id} />
      {s ? <>
        <AddModuleSheet open={sheet === "add"} onClose={() => setSheet(null)} product={product} sub={s} onSave={(after, name) => save(after, "module.add", `${name} added`)} />
        <RenewSheet open={sheet === "renew"} onClose={() => setSheet(null)} product={product} sub={s} initial={renewIds}
          onSave={async (after, pay) => { await save(after, "module.renew", "Renewed"); if (pay) await recordPayment(client.id, pay); }} />
        <LimitsSheet open={sheet === "limits"} onClose={() => setSheet(null)} limits={s.limits} onSave={(limits) => save({ ...s, limits, version: s.version + 1 }, "limits.update", "Limits updated")} />
        <FirstLoginSheet open={sheet === "login"} onClose={() => setSheet(null)} client={client} productId={product.id} />
      </> : null}
    </Card>
  );
}

function PaymentFields({ value, onChange }: { value: { amount: string; method: Payment["method"]; reference: string }; onChange: (v: { amount: string; method: Payment["method"]; reference: string }) => void }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field label="Amount paid (₱)" inputMode="decimal" value={value.amount} onChange={(e) => onChange({ ...value, amount: e.target.value })} hint="Leave blank if unpaid" />
      <Select label="Method" value={value.method} onChange={(e) => onChange({ ...value, method: e.target.value as Payment["method"] })}>
        <option value="gcash">GCash</option><option value="bank">Bank transfer</option><option value="cash">Cash</option><option value="other">Other</option>
      </Select>
      <Field label="Reference no." value={value.reference} onChange={(e) => onChange({ ...value, reference: e.target.value })} />
    </div>
  );
}
const toCentavos = (s: string) => Math.round(parseFloat(s.replace(/[^\d.]/g, "")) * 100);
const blankPay = { amount: "", method: "gcash" as Payment["method"], reference: "" };

function AssignSheet({ open, onClose, packages, current, onSave, productId }: { open: boolean; onClose: () => void; packages: Package[]; current: Subscription | null; productId: string; onSave: (s: Subscription, p: Payment | null) => Promise<void> }) {
  const [pkgId, setPkgId] = useState("");
  const [start, setStart] = useState(todayIso());
  const [term, setTerm] = useState("");
  const [pay, setPay] = useState(blankPay);
  const [busy, setBusy] = useState(false);
  const pkg = packages.find((p) => p.id === pkgId) ?? packages[0];
  const days = Number(term || pkg?.defaultTermDays || 30);
  return (
    <Sheet open={open} onClose={onClose} title={current ? "Change package" : "Assign a package"}
      footer={<><Button variant="plain" onClick={onClose}>Cancel</Button><Button busy={busy} disabled={!pkg || !(days > 0)} onClick={async () => {
        setBusy(true);
        const after = assignPackage(current, pkg!, fromIsoDay(start), days);
        const amt = toCentavos(pay.amount);
        await onSave(after, amt > 0 ? { date: Date.now(), amountCentavos: amt, method: pay.method, reference: pay.reference, productId, covers: { packageId: pkg!.id, periodFrom: fromIsoDay(start), periodTo: fromIsoDay(start) + days * DAY } } : null);
        setBusy(false); setPay(blankPay); onClose();
      }}>{current ? "Change package" : "Assign package"}</Button></>}>
      {packages.length === 0 ? <p className="text-muted">No active packages for this product. Create one in Packages.</p> : (
        <div className="space-y-4">
          <Select label="Package" value={pkg?.id ?? ""} onChange={(e) => { setPkgId(e.target.value); setTerm(""); }}>
            {packages.map((p) => <option key={p.id} value={p.id}>{p.name}{p.listPrice ? `, ₱${(p.listPrice / 100).toLocaleString("en-PH")}` : ""}</option>)}
          </Select>
          {pkg ? <p className="text-sm text-muted">Includes {pkg.modules.length} modules; {pkg.limits.staff} staff, {pkg.limits.courts} courts, {pkg.limits.devices} devices at once.</p> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Starts" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            <Field label="Length (days)" inputMode="numeric" value={term || String(pkg?.defaultTermDays ?? 30)} onChange={(e) => setTerm(e.target.value.replace(/\D/g, ""))} hint={`Ends ${fmtDay(fromIsoDay(start) + days * DAY)}`} />
          </div>
          {current ? <p className="text-sm text-muted">Free and add-on modules stay. Package modules are replaced. Limits change to the new package's.</p> : null}
          <PaymentFields value={pay} onChange={setPay} />
        </div>
      )}
    </Sheet>
  );
}

function AddModuleSheet({ open, onClose, product, sub, onSave }: { open: boolean; onClose: () => void; product: Product; sub: Subscription; onSave: (s: Subscription, name: string) => Promise<void> }) {
  const avail = product.modules.filter((m) => !sub.modules[m.id]);
  const [mid, setMid] = useState("");
  const [source, setSource] = useState<ModuleSource>("free");
  const [until, setUntil] = useState(addDays(todayIso(), 30));
  const [note, setNote] = useState("");
  const m = avail.find((x) => x.id === mid) ?? avail[0];
  return (
    <Sheet open={open} onClose={onClose} title="Add a module"
      footer={<><Button variant="plain" onClick={onClose}>Cancel</Button><Button disabled={!m} onClick={async () => { await onSave(addModule(sub, m!.id, { source, startsAt: Date.now(), expiresAt: expiryFromDay(until), ...(note.trim() ? { note: note.trim() } : {}) }), m!.name); setNote(""); onClose(); }}>Add {m?.name ?? "module"}</Button></>}>
      {avail.length === 0 ? <p className="text-muted">This client already has every module.</p> : (
        <div className="space-y-4">
          <Select label="Module" value={m?.id ?? ""} onChange={(e) => setMid(e.target.value)}>{avail.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
          {m?.description ? <p className="-mt-2 text-sm text-muted">{m.description}</p> : null}
          <div><p className="mb-1.5 text-sm font-medium text-muted">Type</p><Segmented label="Module type" value={source} onChange={setSource} options={[["free", "Free"], ["addon", "Paid add-on"]]} /></div>
          <Field label="Usable until" type="date" value={until} onChange={(e) => setUntil(e.target.value)} hint="It becomes read-only the day after." />
          <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Promo for the first 3 months" />
        </div>
      )}
    </Sheet>
  );
}

function RenewSheet({ open, onClose, product, sub, initial, onSave }: { open: boolean; onClose: () => void; product: Product; sub: Subscription; initial: string[]; onSave: (s: Subscription, p: Payment | null) => Promise<void> }) {
  const [ids, setIds] = useState<string[] | null>(null);
  const sel = ids ?? initial;
  const latest = Math.max(Date.now(), ...sel.map((i) => sub.modules[i]?.expiresAt ?? 0));
  const [until, setUntil] = useState<string | null>(null);
  const day = until ?? addDays(dayFromExpiry(latest), 30);
  const [pay, setPay] = useState(blankPay);
  const close = () => { setIds(null); setUntil(null); setPay(blankPay); onClose(); };
  return (
    <Sheet open={open} onClose={close} title="Renew"
      footer={<><Button variant="plain" onClick={close}>Cancel</Button><Button disabled={!sel.length} onClick={async () => {
        const amt = toCentavos(pay.amount);
        await onSave(renew(sub, sel, expiryFromDay(day)), amt > 0 ? { date: Date.now(), amountCentavos: amt, method: pay.method, reference: pay.reference, productId: sub.productId, covers: { modules: sel, periodTo: expiryFromDay(day) } } : null);
        close();
      }}>Renew {sel.length} {sel.length === 1 ? "module" : "modules"}</Button></>}>
      <div className="space-y-4">
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-muted">Modules</legend>
          <div className="divide-y divide-border rounded-[var(--radius-field)] border border-line">
            {Object.entries(sub.modules).map(([mid, g]) => (
              <label key={mid} className="flex min-h-11 items-center gap-3 px-3">
                <input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={sel.includes(mid)} onChange={(e) => setIds(e.target.checked ? [...sel, mid] : sel.filter((x) => x !== mid))} />
                <span className="flex-1">{product.modules.find((m) => m.id === mid)?.name ?? mid}</span>
                <span className="text-sm text-muted">until {fmtDay(g.expiresAt)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="New end date" type="date" value={day} onChange={(e) => setUntil(e.target.value)} hint="Usable through this day." />
        <PaymentFields value={pay} onChange={setPay} />
      </div>
    </Sheet>
  );
}

function LimitsSheet({ open, onClose, limits, onSave }: { open: boolean; onClose: () => void; limits: Limits; onSave: (l: Limits) => Promise<void> }) {
  const [v, setV] = useState<Record<keyof Required<Limits>, string> | null>(null);
  const cur = v ?? { staff: String(limits.staff), courts: String(limits.courts), devices: String(limits.devices), coaches: String(limits.coaches ?? 3) };
  const n = (k: keyof Required<Limits>) => Math.max(1, parseInt(cur[k] || "0", 10) || 0);
  const close = () => { setV(null); onClose(); };
  return (
    <Sheet open={open} onClose={close} title="Edit limits" footer={<><Button variant="plain" onClick={close}>Cancel</Button><Button onClick={async () => { await onSave({ staff: n("staff"), courts: n("courts"), devices: n("devices"), coaches: Math.max(0, parseInt(cur.coaches || "0", 10) || 0) }); close(); }}>Save limits</Button></>}>
      <div className="grid gap-4 sm:grid-cols-3">
        {(["staff", "courts", "devices", "coaches"] as const).map((k) => (
          <Field key={k} label={k === "staff" ? "Staff logins" : k === "courts" ? "Courts" : k === "coaches" ? "Coaches" : "Devices at once"} inputMode="numeric" value={cur[k]} onChange={(e) => setV({ ...cur, [k]: e.target.value.replace(/\D/g, "") })} />
        ))}
      </div>
      <p className="mt-3 text-sm text-muted">Lowering a limit doesn't remove existing staff or courts. It stops new ones from being added.</p>
    </Sheet>
  );
}

function FirstLoginSheet({ open, onClose, client, productId }: { open: boolean; onClose: () => void; client: ClientDoc; productId: string }) {
  const [username, setUsername] = useState("owner");
  const [name, setName] = useState(client.contact?.person ?? "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open={open} onClose={onClose} title="Create first login"
      footer={<><Button variant="plain" onClick={onClose}>Cancel</Button><Button busy={busy} disabled={password.length < 6 || !username.trim()} onClick={async () => {
        setBusy(true);
        try {
          await api("/tenant/bootstrap", { clientId: client.id, productId, username, password, name });
          await markFirstLogin(client.id, productId, username.trim().toLowerCase());
          toast(`Login created. Share venue code ${client.slug}, username ${username.trim().toLowerCase()} and the password.`);
          setPassword(""); onClose();
        } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
      }}>Create login</Button></>}>
      <div className="space-y-4">
        <p className="text-muted">This login gets full control of {client.name}, including adding their own staff.</p>
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <Field label="Username" value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" />
        <Field label="Temporary password" value={password} onChange={(e) => setPassword(e.target.value)} hint="At least 6 characters. Ask them to change it after signing in." />
      </div>
    </Sheet>
  );
}

function Payments({ client, products }: { client: ClientDoc; products: Product[] }) {
  const pays = useCollection<Payment>(q.payments(client.id), [client.id]);
  const [open, setOpen] = useState(false);
  const [pay, setPay] = useState(blankPay);
  const [pid, setPid] = useState("");
  const [date, setDate] = useState(todayIso());
  const [notes, setNotes] = useState("");
  const total = pays.rows.reduce((s, p) => s + p.amountCentavos, 0);
  const pname = (id: string) => products.find((p) => p.id === id)?.name ?? id;
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div><h2 className="text-lg font-semibold">Payments</h2><p className="text-sm text-muted">₱{(total / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })} received in total</p></div>
        <Button variant="tinted" onClick={() => setOpen(true)}><Icon name="add" />Record payment</Button>
      </div>
      {pays.rows.length === 0 ? <p className="px-5 py-6 text-muted">No payments recorded yet.</p> : (
        <ul className="divide-y divide-border">
          {pays.rows.map((p) => (
            <li key={p.id} className="flex min-h-[52px] items-center gap-3 px-5 py-2">
              <div className="min-w-0 flex-1"><p className="font-medium num">₱{(p.amountCentavos / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })}</p><p className="truncate text-sm text-muted">{pname(p.productId)}, {p.method === "gcash" ? "GCash" : p.method === "bank" ? "Bank" : p.method === "cash" ? "Cash" : "Other"}{p.reference ? `, ref ${p.reference}` : ""}{p.notes ? `, ${p.notes}` : ""}</p></div>
              <p className="text-sm text-muted">{fmtDate(p.date)}</p>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title="Record payment"
        footer={<><Button variant="plain" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={!(toCentavos(pay.amount) > 0)} onClick={async () => {
          await recordPayment(client.id, { date: fromIsoDay(date), amountCentavos: toCentavos(pay.amount), method: pay.method, reference: pay.reference, productId: pid || products[0]?.id || "pos", notes: notes.trim() });
          toast("Payment recorded"); setPay(blankPay); setNotes(""); setOpen(false);
        }}>Record payment</Button></>}>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Product" value={pid || products[0]?.id} onChange={(e) => setPid(e.target.value)}>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
            <Field label="Date paid" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <PaymentFields value={pay} onChange={setPay} />
          <Field label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </Sheet>
    </Card>
  );
}

function ContactCard({ client }: { client: ClientDoc }) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState({ name: client.name, person: client.contact?.person ?? "", mobile: client.contact?.mobile ?? "", email: client.contact?.email ?? "", notes: client.notes ?? "" });
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">Contact</h2><button className="font-semibold text-accent" onClick={() => setEdit(true)}>Edit</button></div>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[140px_1fr]">
        <dt className="text-muted">Contact person</dt><dd>{client.contact?.person || "—"}</dd>
        <dt className="text-muted">Mobile</dt><dd>{client.contact?.mobile || "—"}</dd>
        <dt className="text-muted">Email</dt><dd>{client.contact?.email || "—"}</dd>
        <dt className="text-muted">Notes</dt><dd className="whitespace-pre-wrap">{client.notes || "—"}</dd>
      </dl>
      <Sheet open={edit} onClose={() => setEdit(false)} title="Edit contact" footer={<><Button variant="plain" onClick={() => setEdit(false)}>Cancel</Button><Button onClick={async () => {
        const { logins: _l, ...rest } = client;
        await saveClient({ ...rest, name: v.name.trim() || client.name, notes: v.notes, contact: { person: v.person, mobile: v.mobile, email: v.email } });
        toast("Contact saved"); setEdit(false);
      }}>Save contact</Button></>}>
        <div className="space-y-4">
          <Field label="Venue name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
          <Field label="Contact person" value={v.person} onChange={(e) => setV({ ...v, person: e.target.value })} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Mobile" value={v.mobile} onChange={(e) => setV({ ...v, mobile: e.target.value })} />
            <Field label="Email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
          </div>
          <Field label="Notes" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} />
        </div>
      </Sheet>
    </Card>
  );
}
