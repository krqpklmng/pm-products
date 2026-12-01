import { useEffect, useMemo, useState } from "react";
import { creditCheck, creditSpent, isManager, MEM_LABEL, memStatus, mkLine, nextStart, peso, planEnd, searchAccounts, settleError, todayISO, toMerge, type Account, type MemStatus } from "@pm/shared";
import { Banner, Button, Card, Field, Icon, Segmented, Sheet, toast } from "@pm/ui";
import { useLive, type Order, type Settlement } from "@/data/live";
import { accountActivity, deleteAccount, reverseSettlement, settleAccount } from "@/data/accountWrites";
import { commitSale } from "@/data/writes";
import { useSession } from "@/stores/session";
import { useTabLevel } from "@/lib/useTab";
import { useLoyaltyOn, useMembershipOn } from "@/lib/modules";
import { toCentavos } from "@/lib/money";
import { PinSheet } from "@/components/PinSheet";
import { Avatar } from "@/features/openplay/Avatar";
import { AccountForm, LevelChip } from "./AccountForm";
import { LoyaltyCard } from "./LoyaltyCard";
import { MergeSheet } from "./MergeSheet";
import { SameAsHint } from "./SameAsHint";

const MEM_TONE: Record<MemStatus, string> = { active: "bg-accent-soft text-accent", soon: "bg-[#FFF7ED] text-[#9A3412]", grace: "bg-[#FFF7ED] text-[#9A3412]", expired: "bg-[#FEF2F2] text-danger", none: "bg-fill text-muted" };
export const MemTag = ({ s }: { s: MemStatus }) => <span className={`inline-flex h-6 items-center rounded-full px-2 text-[12px] font-semibold ${MEM_TONE[s]}`}>{MEM_LABEL[s]}</span>;
const fmtD = (iso?: string | null) => (iso ? new Date(iso + "T00:00").toLocaleDateString("en-PH", { dateStyle: "medium" }) : "—");

export function AccountsPage({ admin = false }: { admin?: boolean }) {
  const ro = useTabLevel(admin ? "a_acct" : "acct") !== "edit";
  const { customers, settings } = useLive();
  const memOn = useMembershipOn();
  const [q, setQ] = useState("");
  const [f, setF] = useState<"all" | "owe" | "credit" | "members" | "merge">("all");
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [merge, setMerge] = useState<{ first: Account | null; second?: Account | null } | null>(null);
  const canMerge = isManager(useSession((s) => s.claims?.r ?? "")) && !ro; // removing an account is for managers
  const today = todayISO();
  // sign-ups a cashier marked as someone already on file, waiting for a manager to merge
  const pairs = useMemo(() => toMerge(customers), [customers]);
  const list = useMemo(() => {
    const base = q.trim() ? searchAccounts(customers, q, 200) : customers;
    if (f === "merge") { const ids = new Set(pairs.map(([, s]) => s.id)); return base.filter((c) => ids.has(c.id)); }
    return base.filter((c) => f === "all" || (f === "owe" ? (c.balance ?? 0) > 0 : f === "credit" ? (c.credit ?? 0) > 0 : !!c.memberId));
  }, [customers, q, f, pairs]);
  useEffect(() => { if (f === "merge" && !pairs.length) setF("all"); }, [f, pairs.length]);
  const owed = customers.reduce((s, c) => s + Math.max(0, c.balance ?? 0), 0);
  const credit = customers.reduce((s, c) => s + Math.max(0, c.credit ?? 0), 0);
  const current = customers.find((c) => c.id === open) ?? null;

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-5 py-5">
      <div className="flex flex-wrap items-center gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, Reclub or phone" aria-label="Search accounts" className="min-h-11 min-w-0 flex-1 rounded-[var(--radius-field)] bg-fill px-3.5 outline-none ring-accent focus:ring-2" />
        <Segmented label="Filter" value={f} onChange={setF} options={[["all", "All"], ["owe", "With balance"], ["credit", "With credit"], ...(memOn ? [["members", "Members"] as ["members", string]] : []), ...(pairs.length ? [["merge", `To merge (${pairs.length})`] as ["merge", string]] : [])]} />
        {canMerge ? <Button variant="tinted" onClick={() => setMerge({ first: null })}><Icon name="merge" />Merge accounts</Button> : null}
        {ro ? null : <Button onClick={() => setCreating(true)}><Icon name="person_add" />New account</Button>}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="px-4 py-3"><p className="text-sm text-muted">Accounts</p><p className="text-xl font-semibold num">{customers.length}</p></Card>
        <Card className="px-4 py-3"><p className="text-sm text-muted">Owed to you</p><p className="text-xl font-semibold text-danger num">{peso(owed)}</p></Card>
        <Card className="px-4 py-3"><p className="text-sm text-muted">Customer credit</p><p className="text-xl font-semibold num">{peso(credit)}</p></Card>
        {memOn ? <Card className="px-4 py-3"><p className="text-sm text-muted">Active members</p><p className="text-xl font-semibold num">{customers.filter((c) => ["active", "soon", "grace"].includes(memStatus(c, settings, today))).length}</p></Card> : null}
      </div>
      {list.length === 0 ? (
        <div className="py-14 text-center text-muted"><Icon name="group" size={30} /><p className="mt-2">{q ? "No account matches." : f === "owe" ? "Nobody owes a balance." : f === "credit" ? "Nobody has credit." : "No accounts yet. Add one, or charge an order to a new account."}</p></div>
      ) : (
        <Card className="divide-y divide-border overflow-hidden">
          {list.slice(0, 300).map((c) => (
            <button key={c.id} onClick={() => { const p = f === "merge" && canMerge ? pairs.find(([, s]) => s.id === c.id) : undefined; if (p) setMerge({ first: p[0], second: p[1] }); else setOpen(c.id); }} className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-bg">
              <span className="relative shrink-0">
                {/* Only Reclub players keep a photo: a +1 guest's photo on Reclub is their inviter's. */}
                <Avatar name={c.name} src={c.reclubHandle ? c.avatar : null} size={40} />
                <span className="absolute -bottom-1.5 -right-2 scale-[0.7] rounded-full ring-2 ring-surface"><LevelChip level={c.level} /></span>
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{c.name}{c.nickname ? <span className="font-normal text-muted"> ({c.nickname})</span> : null}{c.signup || c.light ? <span className="ml-2 rounded-full bg-fill px-2 py-0.5 align-middle text-[12px] font-semibold text-muted">{c.signup ? "Sign-up" : "Walk-in"}</span> : null}</p>
                <p className="truncate text-sm text-muted">{f === "merge" ? `Same person as ${pairs.find(([, s]) => s.id === c.id)?.[0].name ?? ""}` : [c.memberId, c.reclubHandle ? `@${c.reclubHandle}` : null, c.phone].filter(Boolean).join(", ") || " "}</p>
              </div>
              {memOn && c.memberId ? <MemTag s={memStatus(c, settings, today)} /> : null}
              <span className={`w-28 text-right font-medium num ${(c.balance ?? 0) > 0 ? "text-danger" : "text-muted"}`}>{peso(c.balance ?? 0)}{(c.credit ?? 0) > 0 ? <span className="block text-[13px] text-accent">{peso(c.credit!)} credit</span> : null}</span>
            </button>
          ))}
        </Card>
      )}
      {current ? <AccountSheet c={current} ro={ro} onMerge={canMerge ? () => { setOpen(null); setMerge({ first: current }); } : undefined} onClose={() => setOpen(null)} /> : null}
      {merge ? <MergeSheet first={merge.first} second={merge.second} onClose={() => setMerge(null)} onMerged={(id) => { setMerge(null); setOpen(id); }} /> : null}
      <AccountForm open={creating} onClose={() => setCreating(false)} onSaved={(id) => setOpen(id)} />
    </div>
  );
}

type Row = { t: number; tag: string; title: string; sub: string; amt: number; pos?: boolean; voided?: boolean; settlement?: Settlement };

function AccountSheet({ c, ro, onMerge, onClose }: { c: Account; ro: boolean; onMerge?: () => void; onClose: () => void }) {
  const role = useSession((s) => s.claims?.r ?? "");
  const { settings, shift, products } = useLive();
  const memOn = useMembershipOn();
  const loyOn = useLoyaltyOn();
  const [act, setAct] = useState<{ orders: Order[]; settlements: Settlement[] } | null>(null);
  const [err, setErr] = useState("");
  const [sheet, setSheet] = useState<null | "edit" | "settle" | "renew" | "reverse">(null);
  const [rev, setRev] = useState<Settlement | null>(null);
  const [all, setAll] = useState(false);
  const load = () => accountActivity(c.id).then(setAct).catch((e: Error) => setErr(e.message));
  useEffect(() => { void load(); }, [c.id, c.balance, c.credit]); // eslint-disable-line react-hooks/exhaustive-deps
  const today = todayISO();
  const cr = creditCheck(c.balance ?? 0, c.creditLimit ?? 0, 0);
  const rows: Row[] = act ? [
    ...act.orders.map((o) => ({ t: o.createdAt?.toMillis() ?? Date.now(), tag: (o as { openPlay?: { label: string } }).openPlay ? "Open Play" : o.status === "charged" || o.payment?.method === "charge" ? "Charged" : o.payment?.method === "credit" ? "Paid with credit" : o.payment?.creditUsed ? "Paid, part credit" : "Paid", title: `Order ${o.orderNo.split("-").pop()}`, sub: [creditSpent(o) && o.status !== "void" ? `${peso(creditSpent(o))} from credit` : null, o.items.map((l) => `${l.qty}× ${l.name}`).join(", ")].filter(Boolean).join(", "), amt: o.total, voided: o.status === "void" })),
    ...act.orders.flatMap((o) => { const k = (o as { slotCancelled?: { as?: string; amount?: number; at?: { toMillis(): number } | null } }).slotCancelled; return k?.as === "credit" && k.amount ? [{ t: k.at?.toMillis() ?? Date.now(), tag: "Credit added", title: `Order ${o.orderNo.split("-").pop()}`, sub: "Open Play slot cancelled", amt: k.amount, pos: true }] : []; }),
    ...act.settlements.map((s) => ({ t: s.createdAt?.toMillis() ?? Date.now(), tag: "Payment received", title: s.method === "cash" ? "Cash" : s.method === "credit" ? "Account credit" : "GCash / Maya", sub: [s.referenceNo, s.status === "reversed" ? `Reversed${s.reverseReason ? `: ${s.reverseReason}` : ""}` : null].filter(Boolean).join(", "), amt: s.amount, pos: true, voided: s.status === "reversed", settlement: s.status === "active" ? s : undefined })),
  ].sort((a, b) => b.t - a.t) : [];
  const spent = act ? act.orders.filter((o) => o.status !== "void").reduce((s, o) => s + o.total, 0) : 0;
  const plans = products.filter((p) => p.membershipPlanId && p.available !== false);
  const ms = memStatus(c, settings, today);

  return (
    <Sheet open onClose={onClose} title={c.name} footer={<>
      {!ro && isManager(role) ? <Button variant="plain" className="mr-auto text-danger" onClick={() => {
        if ((c.balance ?? 0) !== 0) return toast("Settle or reverse the balance first.", "error");
        if ((c.credit ?? 0) > 0) return toast("This account still has credit.", "error");
        if (confirm(`Delete account "${c.name}"? Past orders keep the name, but the account can't be restored.`)) { deleteAccount(c); onClose(); }
      }}>Delete</Button> : null}
      {onMerge ? <Button variant="tinted" onClick={onMerge}><Icon name="merge" />Merge</Button> : null}
      {ro ? null : <Button variant="tinted" onClick={() => setSheet("edit")}><Icon name="edit" />Edit</Button>}
      {!ro && memOn && plans.length ? <Button variant="tinted" onClick={() => setSheet("renew")}><Icon name="card_membership" />{c.memberId ? "Renew" : "Start membership"}</Button> : null}
      {!ro && (c.balance ?? 0) > 0 ? <Button onClick={() => setSheet("settle")}>Receive payment {peso(c.balance ?? 0)}</Button> : null}
    </>}>
      <div className="space-y-5">
        <SameAsHint account={c} readOnly={ro} />
        {c.signup ? <p className="text-[14px] text-muted">Signed up on the sign-up page.{c.marketingOptIn ? " Agreed to marketing emails." : " No marketing emails."}</p> : null}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-[var(--radius-field)] bg-bg p-3"><p className="text-[13px] text-muted">Balance</p><p className={`text-lg font-semibold num ${(c.balance ?? 0) > 0 ? "text-danger" : ""}`}>{peso(c.balance ?? 0)}</p>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-fill"><div className={`h-full ${cr.pct >= 100 ? "bg-danger" : cr.pct >= 80 ? "bg-warn" : "bg-accent"}`} style={{ width: `${cr.pct}%` }} /></div>
            <p className="mt-1 text-[12px] text-muted">{c.light ? "Walk-in: edit to allow charging" : `of ${peso(c.creditLimit ?? 0)} limit`}</p></div>
          <div className="rounded-[var(--radius-field)] bg-bg p-3"><p className="text-[13px] text-muted">Credit</p><p className={`text-lg font-semibold num ${(c.credit ?? 0) > 0 ? "text-accent" : ""}`}>{peso(c.credit ?? 0)}</p><p className="text-[12px] text-muted">{(c.credit ?? 0) > 0 ? "Use in POS or Open Play" : "From cancelled slots"}</p></div>
          <div className="rounded-[var(--radius-field)] bg-bg p-3"><p className="text-[13px] text-muted">Spent</p><p className="text-lg font-semibold num">{peso(spent)}</p><p className="text-[12px] text-muted">{act?.orders.filter((o) => o.status !== "void").length ?? 0} orders</p></div>
          <div className="rounded-[var(--radius-field)] bg-bg p-3"><p className="text-[13px] text-muted">Level</p><div className="mt-1 flex items-center gap-2"><LevelChip level={c.level} /><span className="text-sm">{c.level ?? "Not set"}</span></div></div>
        </div>
        {memOn && c.memberId ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-field)] border border-line px-4 py-3">
            <div><p className="font-semibold">{c.memberId}<span className="ml-2 font-normal text-muted">{c.planName}</span></p><p className="text-sm text-muted">{ms === "expired" || ms === "grace" ? "Ended" : "Until"} {fmtD(c.expiresOn)}</p></div>
            <MemTag s={ms} />
          </div>
        ) : null}
        {loyOn && !err ? <LoyaltyCard c={c} orders={act?.orders ?? null} ro={ro} /> : null}
        <dl className="grid grid-cols-[120px_1fr] gap-x-4 gap-y-1.5 text-[15px]">
          {([["Nickname", c.nickname], ["Reclub", [c.reclubName, c.reclubHandle ? `@${c.reclubHandle}` : null].filter(Boolean).join(" ")], ["Phone", c.phone], ["Email", c.email], ["DUPR ID", c.duprId], ["Plays with", c.pref === "same" ? "Same level only" : c.pref === "any" ? "Anyone" : "Within 1 level"]] as const).map(([a, b]) => (
            <div key={a} className="contents"><dt className="text-muted">{a}</dt><dd className="truncate">{b || "—"}</dd></div>
          ))}
        </dl>
        <section>
          <h3 className="mb-2 font-semibold">Activity</h3>
          {err ? <Banner kind="danger" icon="error">{err}</Banner> : !act ? <p className="text-muted">Loading…</p> : rows.length === 0 ? <p className="text-muted">No activity yet.</p> : (
            <ul className="divide-y divide-border">
              {rows.slice(0, all ? rows.length : 8).map((r, i) => (
                <li key={i} className={`flex items-start gap-3 py-2.5 ${r.voided ? "opacity-50" : ""}`}>
                  <div className="min-w-0 flex-1">
                    <p><span className={`mr-1.5 text-[13px] font-semibold ${r.pos ? "text-accent" : "text-muted"}`}>{r.tag}</span><span className={`font-medium ${r.voided ? "line-through" : ""}`}>{r.title}</span></p>
                    <p className="truncate text-[13px] text-muted">{new Date(r.t).toLocaleDateString("en-PH", { dateStyle: "medium" })}{r.sub ? `, ${r.sub}` : ""}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-medium num">{r.pos ? "+" : ""}{peso(r.amt)}</p>
                    {r.settlement && !ro ? <button className="text-[13px] font-semibold text-danger" onClick={() => { if (!shift) return toast("Open a shift first.", "error"); setRev(r.settlement!); setSheet("reverse"); }}>Reverse</button> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {rows.length > 8 ? <button className="mt-2 font-semibold text-accent" onClick={() => setAll(!all)}>{all ? "Show less" : `Show all ${rows.length}`}</button> : null}
        </section>
      </div>
      {sheet === "edit" ? <AccountForm open account={c} onClose={() => setSheet(null)} /> : null}
      {sheet === "settle" ? <SettleSheet c={c} onClose={() => { setSheet(null); void load(); }} /> : null}
      {sheet === "renew" ? <RenewSheet c={c} onClose={() => setSheet(null)} /> : null}
      <PinSheet open={sheet === "reverse" && !!rev} title="Reverse payment" detail={rev ? `${peso(rev.amount)} goes back onto ${c.name}'s balance${rev.method === "credit" ? " and credit" : ""}.` : null} confirmLabel="Reverse payment"
        onClose={() => { setSheet(null); setRev(null); }} onApproved={(reason) => { try { reverseSettlement(rev!, c, reason); toast("Payment reversed"); } catch (e) { toast((e as Error).message, "error"); } setSheet(null); setRev(null); void load(); }} />
    </Sheet>
  );
}

function SettleSheet({ c, onClose }: { c: Account; onClose: () => void }) {
  const shift = useLive((s) => s.shift);
  const [amt, setAmt] = useState("");
  const [m, setM] = useState<"cash" | "gcash_maya" | "card">("cash");
  const cardOn = useLive((s) => !!s.settings.cardEnabled);
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const v = toCentavos(amt);
  const e = settleError(v, c.balance ?? 0) ?? (m !== "cash" && !ref.trim() ? "Enter the GCash / Maya reference no." : null);
  return (
    <Sheet open onClose={onClose} title={`Receive payment from ${c.name}`} footer={<><Button variant="plain" onClick={onClose}>Cancel</Button><Button busy={busy} disabled={!!e || !shift} onClick={async () => {
      setBusy(true);
      try { await settleAccount(c, v, m, ref.trim() || null); toast(`${peso(v)} received. New balance ${peso((c.balance ?? 0) - v)}.`); onClose(); } catch (x) { toast((x as Error).message, "error"); } finally { setBusy(false); }
    }}>Receive {Number.isFinite(v) && v > 0 ? peso(v) : "payment"}</Button></>}>
      <div className="space-y-4">
        {!shift ? <Banner kind="warn" icon="schedule">Open a shift before receiving payments.</Banner> : null}
        <p className="text-muted">Balance <b className="text-ink num">{peso(c.balance ?? 0)}</b>. Oldest unpaid orders are paid first.</p>
        <Field label="Amount (₱)" inputMode="decimal" autoFocus value={amt} onChange={(x) => setAmt(x.target.value)} />
        <button className="min-h-11 rounded-[var(--radius-field)] bg-accent-soft px-4 font-medium text-accent" onClick={() => setAmt(((c.balance ?? 0) / 100).toFixed(2))}>Full balance</button>
        <Segmented label="Method" value={m} onChange={setM} options={[["cash", "Cash"], ["gcash_maya", "GCash / Maya"], ...(cardOn ? [["card", "Card"] as ["card", string]] : [])]} />
        {m !== "cash" ? <Field label={m === "card" ? "Approval code or last 4 digits" : "Reference no."} value={ref} onChange={(x) => setRef(x.target.value)} /> : null}
        {amt && e && e !== "Enter the GCash / Maya reference no." ? <p className="text-sm text-danger">{e}</p> : null}
      </div>
    </Sheet>
  );
}

function RenewSheet({ c, onClose }: { c: Account; onClose: () => void }) {
  const { products, shift } = useLive();
  const plans = products.filter((p) => p.membershipPlanId && p.available !== false);
  const [pid, setPid] = useState((plans.find((p) => p.membershipPlanId === c.planId) ?? plans[0])?.id ?? "");
  const [m, setM] = useState<"cash" | "gcash_maya">("cash");
  const [ref, setRef] = useState("");
  const p = plans.find((x) => x.id === pid);
  const start = nextStart(c, todayISO()), end = p ? planEnd(start, p.memLenN ?? 1, p.memLenU ?? "months") : start;
  return (
    <Sheet open onClose={onClose} title={`${c.memberId ? "Renew" : "Start"} membership`} footer={<><Button variant="plain" onClick={onClose}>Cancel</Button><Button disabled={!p || !shift || (m === "gcash_maya" && !ref.trim())} onClick={() => {
      try {
        const r = commitSale({ items: [mkLine(p!, [], null)], discount: null, method: m, received: p!.price, referenceNo: m === "gcash_maya" ? ref : null, customerName: c.name, account: c });
        toast(`${r.member?.memberId ?? "Member"} paid until ${fmtD(r.member?.expiresOn)}`); onClose();
      } catch (x) { toast((x as Error).message, "error"); }
    }}>Receive {p ? peso(p.price) : ""}</Button></>}>
      <div className="space-y-4">
        {!shift ? <Banner kind="warn" icon="schedule">Open a shift before receiving payments.</Banner> : null}
        <p className="text-muted">Member ID {c.memberId ? <b className="text-ink">{c.memberId}</b> : "is given when paid"}.</p>
        <div className="space-y-2" role="radiogroup" aria-label="Plan">
          {plans.map((x) => (
            <button key={x.id} role="radio" aria-checked={x.id === pid} onClick={() => setPid(x.id)} className={`flex min-h-14 w-full items-center justify-between rounded-[var(--radius-field)] border px-4 text-left ${x.id === pid ? "border-accent bg-accent-soft" : "border-line"}`}>
              <span><span className="block font-medium">{x.name}</span><span className="text-[13px] text-muted">{x.memLenN ?? 1} {(x.memLenU ?? "months") === "days" ? "days" : (x.memLenN ?? 1) === 1 ? "month" : "months"}</span></span><b className="num">{peso(x.price)}</b>
            </button>
          ))}
        </div>
        <p>Covers <b>{fmtD(start)}</b> to <b>{fmtD(end)}</b></p>
        <Segmented label="Method" value={m} onChange={setM} options={[["cash", "Cash"], ["gcash_maya", "GCash / Maya"]]} />
        {m === "gcash_maya" ? <Field label="Reference no." value={ref} onChange={(x) => setRef(x.target.value)} /> : null}
      </div>
    </Sheet>
  );
}
