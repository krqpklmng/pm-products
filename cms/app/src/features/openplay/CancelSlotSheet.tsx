import { useEffect, useMemo, useState } from "react";
import { dateKey, findAccountFor, opKey, peso, searchAccounts, type Account, type RcPlayer } from "@pm/shared";
import { Banner, Button, Field, Icon, Sheet, toast } from "@pm/ui";
import { useLive } from "@/data/live";
import { listFor, useOP, type PaidDoc } from "@/data/openplay";
import { cancelSlot, slotOrder, transferSlot, type SlotOrder } from "@/data/opWrites";
import { Avatar } from "./Avatar";

const FROM: Record<string, string> = { confirmed: "Confirmed", waitlisted: "Waitlisted", manual: "Added manually" };
type Step = { k: "choose" } | { k: "cancel" } | { k: "pick" } | { k: "new" } | { k: "confirm"; to: RcPlayer; isNew: boolean };

/** Cancel a slot that isn't checked in, or give it to another player (V1 opCancel / opTransfer). */
export function CancelSlotSheet({ pd, onClose }: { pd: PaidDoc; onClose: () => void }) {
  const customers = useLive((s) => s.customers);
  const op = useOP();
  const [o, setO] = useState<SlotOrder | null | undefined>(undefined);
  const [err, setErr] = useState("");
  const [tries, setTries] = useState(0);
  const [step, setStep] = useState<Step>({ k: "choose" });
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [name, setName] = useState("");
  const [acct, setAcct] = useState<Account | null>(null);

  useEffect(() => {
    let live = true;
    setErr(""); setO(undefined);
    slotOrder(pd).then((x) => { if (live) setO(x); }, (e: Error) => { if (live) setErr(e.message); });
    return () => { live = false; };
  }, [pd.orderId, tries]); // eslint-disable-line react-hooks/exhaustive-deps

  const no = pd.orderNo ? `order #${pd.orderNo.split("-").pop()}` : "the order";
  const list = useMemo(() => listFor(pd.session, op), [pd.session, op.data, op.manual]); // eslint-disable-line react-hooks/exhaustive-deps
  const term = q.trim().toLowerCase().replace(/^@/, "");
  const people = list.filter((p) => FROM[p.sec ?? ""] && !op.paid[opKey(dateKey(), pd.session, p)] && (!term || p.name.toLowerCase().includes(term) || (p.handle ?? "").toLowerCase().includes(term)));
  const sug = useMemo(() => (acct ? [] : searchAccounts(customers, name, 5)), [acct, customers, name]);
  const nm = (acct?.name ?? name).trim();
  const taken = !!nm && list.some((p) => p.name.trim().toLowerCase() === nm.toLowerCase());

  const gone = o === null || o?.status === "void", owed = o?.status === "charged", part = owed && (o?.amountPaid ?? 0) > 0, total = o?.total ?? 0, free = !owed && !(total > 0);
  const effect = gone ? `${pd.name} is removed from the list.`
    : owed ? `Order is voided and ${peso(total)} comes off ${o?.customerName || pd.name}'s balance. The slot becomes free.`
    : free ? "The slot becomes free. The free pass is not given back."
    : `${peso(total)} goes to ${customers.find((c) => c.id === pd.cid)?.name ?? pd.name}'s account as credit. The slot becomes free.`;
  const moves = owed ? `The order and the ${peso(total)} balance move to them.` : `The ${free ? "free pass" : "payment"} and order move to them.`;

  async function run(f: () => Promise<string>) {
    setBusy(true);
    try { toast(await f(), "ok"); onClose(); }
    catch (e) { toast((e as Error).message, "error"); setBusy(false); }
  }
  const back = (to: Step) => <Button variant="plain" className="w-full" disabled={busy} onClick={() => setStep(to)}>Back</Button>;
  const cancelBtn = (label: string) => <Button variant="danger" className="w-full" busy={busy} onClick={() => void run(() => cancelSlot(pd))}>{label}</Button>;

  let title = pd.name, body: React.ReactNode, footer: React.ReactNode = <Button variant="plain" className="w-full" onClick={onClose}>Keep slot</Button>;
  if (pd.checkedIn) body = <Banner kind="warn" icon="info">Undo the check-in first.</Banner>;
  else if (err) {
    body = <Banner kind="warn" icon="cloud_off">Couldn't load {no}. Check your connection and try again.</Banner>;
    footer = <div className="grid gap-2"><Button className="w-full" onClick={() => setTries((n) => n + 1)}>Try again</Button>{footer}</div>;
  } else if (o === undefined) body = <p className="py-6 text-center text-muted">Loading {no}…</p>;
  else if (gone) {
    body = <p className="text-muted">{o ? "This order is already void." : "The order for this slot can't be found."} {effect}</p>;
    footer = <div className="grid gap-2">{cancelBtn("Remove from list")}{footer}</div>;
  } else if (part) body = <Banner kind="warn" icon="info">Part of this order is already paid ({peso(o.amountPaid!)}). Reverse that payment in the account first, then cancel.</Banner>;
  else if (step.k === "choose") {
    body = (
      <>
        <p className="mb-3 text-muted">{owed ? `${peso(total)} not paid yet` : free ? "Free pass" : `${peso(total)} paid`}, {no}</p>
        <div className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
          <Choice icon="swap_horiz" tone="text-accent" title="Transfer slot" sub={`Give it to a confirmed, waitlisted or new player. ${moves}`} onClick={() => setStep({ k: "pick" })} />
          <Choice icon={owed || free ? "event_busy" : "account_balance_wallet"} tone="text-danger" title={owed || free ? "Cancel slot" : "Cancel and keep as credit"} sub={effect} onClick={() => setStep({ k: "cancel" })} />
        </div>
      </>
    );
  } else if (step.k === "cancel") {
    title = `Cancel ${pd.name}'s slot?`;
    body = <p>{effect}</p>;
    footer = <div className="grid gap-2">{cancelBtn(owed || free ? "Cancel slot" : "Cancel and keep as credit")}{back({ k: "choose" })}</div>;
  } else if (step.k === "pick") {
    title = `Transfer ${pd.name}'s slot`;
    body = (
      <>
        <label className="flex min-h-12 items-center gap-2 rounded-[var(--radius-field)] bg-fill px-3.5 ring-accent focus-within:ring-2">
          <Icon name="search" className="text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search player" aria-label="Search player to transfer to" className="min-w-0 flex-1 bg-transparent outline-none" />
        </label>
        {people.length ? (
          <div className="mt-3 divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
            {people.map((p, i) => (
              <button key={`${p.handle ?? p.name}${i}`} onClick={() => setStep({ k: "confirm", to: p, isNew: false })} className="flex min-h-14 w-full items-center gap-3 px-3.5 py-2 text-left hover:bg-bg">
                <Avatar name={p.name} src={p.avatar} />
                <span className="min-w-0"><span className="block truncate font-medium">{p.name}</span><span className="block truncate text-[13px] text-muted">{FROM[p.sec!]}{p.handle ? `, @${p.handle}` : ""}</span></span>
              </button>
            ))}
          </div>
        ) : <p className="mt-3 text-muted">{term ? "No match. Add them as a new player." : "No confirmed or waitlisted player is without a slot. Add a new player."}</p>}
      </>
    );
    footer = <div className="grid gap-2"><Button variant="tinted" className="w-full" onClick={() => setStep({ k: "new" })}><Icon name="person_add" /> Add new player</Button>{back({ k: "choose" })}</div>;
  } else if (step.k === "new") {
    title = "Transfer to a new player";
    body = (
      <>
        <Field label="Name" value={acct ? acct.name : name} autoFocus autoComplete="off" onChange={(e) => { setAcct(null); setName(e.target.value); }}
          hint={taken ? "That player is already on the list. Go back and pick them there." : acct ? "Linked to this account." : "Type a new name, or pick an existing account below."} />
        {sug.length ? (
          <div className="mt-3 divide-y divide-line rounded-[var(--radius-card)] border border-border">
            {sug.map((c) => (
              <button key={c.id} onClick={() => setAcct(c)} className="flex min-h-12 w-full items-center gap-2 px-3.5 text-left hover:bg-fill">
                <span className="font-medium">{c.name}</span><span className="truncate text-[13px] text-muted">{c.reclubName || c.nickname || c.phone || ""}</span>
              </button>
            ))}
          </div>
        ) : null}
      </>
    );
    footer = <div className="grid gap-2"><Button className="w-full" disabled={!nm || taken} onClick={() => setStep({ k: "confirm", isNew: true, to: { id: null, handle: null, name: nm, avatar: acct?.avatar ?? null, guest: true, acct: acct?.id, sec: "manual" } })}>Continue</Button>{back({ k: "pick" })}</div>;
  } else {
    const { to, isNew } = step, a = findAccountFor(customers, to);
    title = `Transfer to ${to.name}?`;
    body = <p>{pd.name}'s slot goes to {to.name}. {moves} {a ? `Account: ${a.name}.` : "A new account will be created."}</p>;
    footer = <div className="grid gap-2"><Button className="w-full" busy={busy} onClick={() => void run(async () => { await transferSlot(pd, to, isNew); return `Slot transferred to ${to.name}`; })}>Transfer slot</Button>{back({ k: isNew ? "new" : "pick" })}</div>;
  }
  return <Sheet open onClose={onClose} title={title} footer={footer}>{body}</Sheet>;
}

function Choice({ icon, tone, title, sub, onClick }: { icon: string; tone: string; title: string; sub: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex min-h-16 w-full items-center gap-3 px-3.5 py-3 text-left hover:bg-bg">
      <Icon name={icon} className={tone} />
      <span className="min-w-0"><span className="block font-medium">{title}</span><span className="block text-[13px] text-muted">{sub}</span></span>
    </button>
  );
}
