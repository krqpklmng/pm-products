import { useEffect, useMemo, useState } from "react";
import { creditSplit, findAccountFor, opKey, opPrice, peso, searchAccounts, sessionTier, todayISO, dateKey, type Account, type ClubSession, type PayMethod, type RcPlayer } from "@pm/shared";
import { Banner, Button, Icon, Sheet, toast } from "@pm/ui";
import { useLive } from "@/data/live";
import { useOP } from "@/data/openplay";
import { ensureAccount, payOpenPlay, removeManual, voucherInfo, type VoucherCheck } from "@/data/opWrites";
import { useMembershipOn } from "@/lib/modules";
import { fromCentavos, toCentavos } from "@/lib/money";
import { Avatar } from "./Avatar";
import { SameAsHint } from "@/features/accounts/SameAsHint";

type M = "cash" | "gcash_maya" | "voucher" | "credit";
const TILES: Record<M, [string, string, string]> = {
  cash: ["Cash", "payments", "var(--color-pay-cash)"], gcash_maya: ["GCash / Maya", "qr_code_2", "var(--color-pay-ewallet)"],
  voucher: ["Free pass", "confirmation_number", "var(--color-pay-voucher)"], credit: ["Credit", "account_balance_wallet", "var(--color-pay-credit)"],
};

/** Record an Open Play payment for one player (V1 opPay): cash, GCash / Maya, free pass, account credit, or settle later. */
export function OpPaySheet({ player, session, onClose }: { player: RcPlayer; session: ClubSession; onClose: () => void }) {
  const { customers, products, groups, settings, shift } = useLive();
  const { sessions, data, rules } = useOP();
  const memberOn = useMembershipOn();
  const host = player.sec === "host";
  const [acct, setAcct] = useState<Account | null>(() => findAccountFor(customers, player));
  const [method, setMethod] = useState<M>(host ? "voucher" : "cash");
  const [q, setQ] = useState("");
  const [ref, setRef] = useState("");
  const [code, setCode] = useState("");
  const [chk, setChk] = useState<VoucherCheck | null>(null);
  const [busy, setBusy] = useState(false);

  const prod = products.find((p) => p.name.trim().toLowerCase() === "open play");
  const tier = sessionTier(sessions, session.code);
  const opt = (prod?.modifierGroupIds ?? []).flatMap((gid) => groups.find((g) => g.id === gid)?.options ?? []).find((o) => o.name.trim().toLowerCase() === tier);
  const fee = data[session.code]?.fee ?? null;
  const pr = opPrice({ fee, menuPrice: prod?.price ?? 0, optionDelta: opt?.priceDelta ?? 0, account: acct, rules, settings, today: todayISO(), memberOn });
  const [part, setPart] = useState(false);
  const credit = acct?.credit ?? 0, canPart = credit > 0 && credit < pr.price && (method === "cash" || method === "gcash_maya");
  const { used, rest } = creditSplit(part && canPart ? credit : 0, pr.price);
  const [received, setReceived] = useState(fromCentavos(pr.price));
  useEffect(() => setReceived(fromCentavos(rest)), [rest]);
  const creditOk = pr.price > 0 && credit >= pr.price;
  const tiles: M[] = ["cash", "gcash_maya", "voucher", ...(credit > 0 ? (["credit"] as M[]) : [])];
  const rec = toCentavos(received), short = method === "cash" ? rest - rec : 0;
  const vk = code.trim().toUpperCase();
  useEffect(() => {
    setChk(null);
    if (!vk) return;
    let live = true;
    const h = setTimeout(() => void voucherInfo(vk).then((r) => { if (live) setChk(r); }), 400);
    return () => { live = false; clearTimeout(h); };
  }, [vk]);
  const matches = useMemo(() => (acct ? [] : searchAccounts(customers, q, 5)), [acct, customers, q]);

  const blocked = !shift ? "Open a shift first." : !prod ? 'Create a product named "Open Play" in Settings > Menu first.' : null;
  const canPay = !blocked && !busy && (method === "cash" ? short <= 0 : method === "gcash_maya" ? !!ref.trim() : method === "credit" ? creditOk : true);
  const who = acct?.name ?? player.name;

  async function go(later: boolean) {
    if (blocked) return;
    let v: VoucherCheck | null = null;
    if (!later && method === "voucher" && vk) {
      setBusy(true); v = chk?.code === vk ? chk : await voucherInfo(vk); setBusy(false);
      if (v.warn && !window.confirm(`${v.warn}\n\nRecord the free pass anyway?`)) return;
    }
    try {
      const a = ensureAccount(player, acct);
      const m: PayMethod = later ? "charge" : method;
      const r = payOpenPlay({ player, session, label: tier, account: a, method: m, received: m === "cash" ? rec : rest, creditUsed: later ? 0 : used, referenceNo: m === "gcash_maya" ? ref.trim() : null,
        price: pr.price, fee, srp: pr.srp, memberId: pr.source === "member" ? a.memberId ?? null : null, voucher: v ?? (vk ? { code: vk, voucher: null, uses: 0, warn: null } : null), key: opKey(dateKey(), session.code, player) });
      toast(later ? `${who}: ${peso(pr.price)} added to their balance` : `${player.name} paid, order #${String(r.n).padStart(4, "0")}`, "ok");
      onClose();
    } catch (e) { toast((e as Error).message, "error"); }
  }

  return (
    <Sheet open onClose={onClose} title="Record payment"
      footer={<div className="grid gap-2">
        <Button className="w-full" disabled={!canPay} busy={busy} onClick={() => void go(false)}>Confirm and record payment</Button>
        {method === "cash" || method === "gcash_maya" ? (
          <Button variant="tinted" className="w-full flex-col !gap-0 py-2" disabled={!!blocked} onClick={() => void go(true)}>
            Confirm now, settle later<span className="text-[12px] font-normal opacity-80">{peso(pr.price)} goes to {who}'s balance</span>
          </Button>) : null}
        {player.manual ? <Button variant="plain" className="w-full !text-danger" onClick={() => { removeManual(player.manual!); onClose(); }}>Remove from list</Button> : null}
      </div>}>
      <div className="flex flex-col items-center text-center">
        <Avatar name={player.name} src={player.avatar} size={56} />
        <div className="mt-2 text-[19px] font-semibold">{player.name}</div>
        <div className="flex items-center gap-1.5 text-[14px] text-muted">
          {host ? <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[12px] font-semibold text-accent">Host</span> : null}
          {player.handle ? `@${player.handle}` : player.guest ? "+1 guest" : "No Reclub ID"}
        </div>
      </div>
      <div className="mt-4 flex items-baseline justify-between rounded-[var(--radius-card)] bg-bg px-4 py-3">
        <span className="text-muted">Open Play</span><b className="num text-[24px]">{peso(pr.price)}</b>
      </div>
      <p className="mt-1.5 px-1 text-[13px] text-muted">
        {pr.source === "member" ? `Member price for ${acct?.memberId} (regular ${peso(pr.srp!)})` : pr.source === "reclub" ? "Per-player fee from Reclub" : `Menu price${tier ? `, ${tier}` : ""}`}
      </p>
      {fee == null && prod && !opt && tier ? <Banner kind="warn" icon="tune">No "{tier}" option on Open Play yet. Add it in Settings &gt; Menu &gt; Option groups.</Banner> : null}
      {blocked ? <Banner kind="warn" icon="lock_clock">{blocked}</Banner> : null}

      <div className="mt-4 rounded-[var(--radius-card)] border border-border">
        <div className="flex min-h-12 items-center gap-3 px-3">
          <Icon name="person" className="text-muted" />
          <span className="text-muted">Account</span>
          <span className="ml-auto truncate font-medium">{acct ? acct.name : <span className="text-accent">New account will be created</span>}</span>
          {acct ? <button className="min-h-11 px-2 text-[15px] font-medium text-link" onClick={() => setAcct(null)}>Change</button> : null}
        </div>
        {acct ? <div className="border-t border-line p-2 empty:hidden"><SameAsHint account={acct} onUse={(id) => setAcct(useLive.getState().customers.find((c) => c.id === id) ?? null)} /></div> : (
          <div className="border-t border-line">
            <label className="flex min-h-12 items-center gap-3 px-3">
              <Icon name="search" className="text-muted" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Or link an existing account" aria-label="Link an existing account" className="min-w-0 flex-1 bg-transparent outline-none" />
            </label>
            {matches.map((c) => (
              <button key={c.id} onClick={() => { setAcct(c); setQ(""); }} className="flex min-h-11 w-full items-center gap-2 border-t border-line px-3 text-left hover:bg-fill">
                <b className="font-medium">{c.name}</b><span className="truncate text-[13px] text-muted">{c.reclubName || c.nickname || ""}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mb-2 mt-4 text-[13px] font-semibold text-muted">Pay with</div>
      <div role="radiogroup" aria-label="Payment method" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map((k) => {
          const [label, icon, color] = TILES[k], on = method === k, dis = k === "credit" && !creditOk;
          return (
            <button key={k} role="radio" aria-checked={on} disabled={dis} onClick={() => setMethod(k)} style={{ ["--mc" as string]: color }}
              className={`relative flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-[var(--radius-field)] border-2 px-2 text-[14px] font-medium transition disabled:opacity-40 ${on ? "border-[var(--mc)] bg-[color-mix(in_srgb,var(--mc)_8%,white)] text-[var(--mc)]" : "border-border"}`}>
              <Icon name={icon} />{label}
              {k === "credit" ? <small className="text-[11px] font-normal">{creditOk ? peso(credit) : `${peso(credit)}, use part below`}</small> : null}
            </button>
          );
        })}
      </div>

      {canPart ? (
        <label className="mt-3 flex min-h-12 cursor-pointer items-center gap-3 rounded-[var(--radius-field)] border border-border px-4 py-2">
          <input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={part} onChange={(e) => setPart(e.target.checked)} />
          <span className="text-[15px]">Use {peso(credit)} credit first{part ? `, ${peso(rest)} left to pay` : ""}</span>
        </label>
      ) : null}
      <div className="mt-4">
        {method === "cash" ? (
          <label className="block">
            <span className="sr-only">Amount received</span>
            <span className="flex min-h-14 items-center gap-2 rounded-[var(--radius-field)] bg-fill px-4 ring-accent focus-within:ring-2">
              <b className="text-muted">₱</b>
              <input inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} onFocus={(e) => e.target.select()} className="num min-w-0 flex-1 bg-transparent text-[22px] font-semibold outline-none" />
            </span>
            <span className={`mt-1.5 block px-1 text-[13px] ${short > 0 ? "text-danger" : "text-muted"}`}>{short > 0 ? `Short ${peso(short)}` : rec > rest ? `Change ${peso(rec - rest)}` : "Amount received"}</span>
          </label>
        ) : method === "gcash_maya" ? (
          <div>
            <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Reference no." aria-label="GCash / Maya reference no." autoComplete="off"
              className="min-h-14 w-full rounded-[var(--radius-field)] bg-fill px-4 outline-none ring-accent focus:ring-2" />
            <span className="mt-1.5 block px-1 text-[13px] text-muted">Needed to record the payment now. Collect {peso(rest)}.</span>
          </div>
        ) : method === "voucher" ? (
          <div>
            <div className="flex items-center gap-2 rounded-[var(--radius-field)] bg-[color-mix(in_srgb,var(--color-pay-voucher)_8%,white)] px-4 py-3 text-[15px] text-[var(--color-pay-voucher)]">
              <Icon name="redeem" /> Free, {peso(pr.price)} covered
            </div>
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Voucher code (optional)" aria-label="Voucher code" autoComplete="off" autoCapitalize="characters"
              className="mt-2 min-h-12 w-full rounded-[var(--radius-field)] bg-fill px-4 uppercase outline-none ring-accent focus:ring-2" />
            <span className={`mt-1.5 block px-1 text-[13px] ${chk?.warn ? "text-warn" : chk ? "text-accent" : "text-muted"}`}>
              {!vk ? "Leave blank for a free pass without a code." : !chk ? "Checking code…" : chk.warn ? `${chk.warn} You can still record it.` : `Valid voucher${chk.voucher?.label ? `, ${chk.voucher.label}` : ""}`}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-[var(--radius-field)] bg-[color-mix(in_srgb,var(--color-pay-credit)_10%,white)] px-4 py-3 text-[15px]">
            <Icon name="account_balance_wallet" className="text-[var(--color-pay-credit)]" />
            <span>Uses {peso(pr.price)} of {acct?.name}'s credit. {peso(credit - pr.price)} left after.</span>
          </div>
        )}
      </div>
    </Sheet>
  );
}
