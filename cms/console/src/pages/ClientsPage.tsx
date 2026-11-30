import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { Client, Subscription } from "@pm/shared";
import { Button, Card, Field, Icon, Sheet, toast } from "@pm/ui";
import { Chip, Empty, Page } from "../components/Layout";
import { q, saveClient, useCollection } from "../lib/data";
import { daysLeft, fmtDay, slugify } from "../lib/helpers";

export function ClientsPage() {
  const clients = useCollection<Client>(q.clients());
  const subs = useCollection<Subscription>(q.subscriptionsAll());
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const byClient = useMemo(() => {
    const m: Record<string, Subscription[]> = {};
    for (const s of subs.rows) (m[s.path.split("/")[1]!] ??= []).push(s);
    return m;
  }, [subs.rows]);
  const rows = clients.rows.filter((c) => (c.name + " " + c.slug).toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <Page title="Clients" actions={<Button onClick={() => setOpen(true)}><Icon name="add" />New client</Button>}>
      {clients.error ? <p className="mb-4 text-danger">Can't load clients: {clients.error}</p> : null}
      {clients.rows.length > 6 ? (
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or venue code" aria-label="Search clients"
          className="mb-4 min-h-11 w-full rounded-[var(--radius-field)] bg-fill px-3.5 outline-none ring-accent focus:ring-2 sm:max-w-sm" />
      ) : null}
      {!clients.loading && clients.rows.length === 0 ? (
        <Empty icon="storefront" title="No clients yet">Add your first venue, then assign it a package.</Empty>
      ) : (
        <Card className="divide-y divide-border overflow-hidden">
          {rows.map((c) => {
            const ss = byClient[c.id] ?? [];
            const all = ss.flatMap((s) => Object.values(s.modules).map((g) => g.expiresAt));
            const expired = all.filter((e) => e <= Date.now()).length;
            const next = all.filter((e) => e > Date.now()).sort((a, b) => a - b)[0];
            const left = next ? daysLeft(next) : null;
            return (
              <Link key={c.id} to={`/clients/${c.id}`} className="flex min-h-[64px] items-center gap-4 px-4 py-3 hover:bg-bg">
                <div className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-accent-soft font-semibold text-accent">{c.name.slice(0, 1).toUpperCase()}</div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{c.name}</p>
                  <p className="truncate text-sm text-muted">{c.slug}{ss.length ? `, ${ss.map((s) => s.packageName ?? "Custom").join(", ")}` : ", no package yet"}</p>
                </div>
                <div className="hidden text-right text-sm sm:block">
                  {expired ? <p className="text-danger">{expired} {expired === 1 ? "module" : "modules"} expired</p> : null}
                  {next ? <p className={left! <= 7 ? "text-[#9A3412]" : "text-muted"}>Next expiry {fmtDay(next)}</p> : null}
                </div>
                {c.status === "suspended" ? <Chip tone="bad">Suspended</Chip> : ss.some((s) => s.status === "trial") ? <Chip tone="info">Trial</Chip> : ss.length ? <Chip tone="ok">Active</Chip> : <Chip>Setup</Chip>}
                <Icon name="chevron_right" className="text-muted" />
              </Link>
            );
          })}
        </Card>
      )}
      <NewClientSheet open={open} onClose={() => setOpen(false)} taken={clients.rows.map((c) => c.slug)} />
    </Page>
  );
}

function NewClientSheet({ open, onClose, taken }: { open: boolean; onClose: () => void; taken: string[] }) {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [person, setPerson] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const code = slugTouched ? slugify(slug) : slugify(name);
  const err = !code ? "" : code.length < 2 ? "Use at least 2 characters." : taken.includes(code) ? "Another client already uses this venue code." : "";

  async function create() {
    setBusy(true);
    try {
      const id = code;
      await saveClient({ id, name: name.trim(), slug: code, status: "active", contact: { person: person.trim(), mobile: mobile.trim(), email: email.trim() } });
      toast(`${name.trim()} added`);
      onClose();
      nav(`/clients/${id}`);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally { setBusy(false); }
  }

  return (
    <Sheet open={open} onClose={onClose} title="New client"
      footer={<><Button variant="plain" onClick={onClose}>Cancel</Button><Button onClick={() => void create()} busy={busy} disabled={!name.trim() || !code || !!err}>Add client</Button></>}>
      <div className="space-y-4">
        <Field label="Venue name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <Field label="Venue code" value={slugTouched ? slug : code} onChange={(e) => { setSlugTouched(true); setSlug(e.target.value); }}
          hint={`Staff sign in with this code. It can't be changed later.`} error={err || undefined} autoCapitalize="none" />
        <Field label="Contact person" value={person} onChange={(e) => setPerson(e.target.value)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Mobile" value={mobile} onChange={(e) => setMobile(e.target.value)} inputMode="tel" />
          <Field label="Email" value={email} onChange={(e) => setEmail(e.target.value)} type="email" />
        </div>
      </div>
    </Sheet>
  );
}
