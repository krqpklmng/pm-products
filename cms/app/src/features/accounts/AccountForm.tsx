import { useState } from "react";
import { serverTimestamp } from "firebase/firestore";
import { CUSTOMER_SOURCES, LEVELS, LEVEL_HELP, PLAY_PREFS, type Account, type CustomerSource } from "@pm/shared";
import { useLive } from "@/data/live";
import { useSession } from "@/stores/session";
import { Button, Field, Sheet, toast } from "@pm/ui";
import { createAccount, reclubTaken, updateAccount, type AccountInput } from "@/data/accountWrites";

export function LevelChip({ level }: { level?: string | null }) {
  const L = LEVELS.find((x) => x[0] === level);
  if (!L) return <span className="inline-grid size-7 place-items-center rounded-full border border-dashed border-border text-[12px] text-muted">–</span>;
  return <span className="inline-grid size-7 place-items-center rounded-full border border-line text-[12px] font-bold" style={{ background: L[3], color: L[4] }} title={L[0]}>{L[1]}</span>;
}

/** New / edit account (V1 fields: profile, Reclub, contact, level, plays with). */
export function AccountForm({ open, account, initialName = "", onClose, onSaved }: { open: boolean; account?: Account | null; initialName?: string; onClose: () => void; onSaved?: (id: string, name: string) => void }) {
  const [v, setV] = useState<AccountInput>(() => ({
    name: account?.name ?? initialName, nickname: account?.nickname ?? "", reclubName: account?.reclubName ?? "", reclubHandle: account?.reclubHandle ?? "",
    phone: account?.phone ?? "", email: account?.email ?? "", duprId: account?.duprId ?? "", level: account?.level ?? null, pref: account?.pref ?? "near", source: account?.source ?? null,
  }));
  const role = useSession((s) => s.claims?.r ?? ""), owner = role === "owner" || role === "superadmin";
  const [err, setErr] = useState("");
  const [mkt, setMkt] = useState(!!account?.marketingOptIn);
  const set = (k: keyof AccountInput, x: string | null) => setV({ ...v, [k]: x });
  function save() {
    const name = (v.name ?? "").trim();
    if (!name) return setErr("Enter the name.");
    const clean: AccountInput = { name, nickname: v.nickname?.trim() || null, reclubName: v.reclubName?.trim() || null, reclubHandle: (v.reclubHandle ?? "").trim().replace(/^@/, "").toLowerCase() || null,
      phone: v.phone?.trim() || null, email: v.email?.trim() || null, duprId: v.duprId?.trim() || null, level: v.level || null, pref: v.pref ?? "near", source: v.source ?? null };
    if (reclubTaken(clean.reclubHandle, account?.id)) return setErr("That Reclub ID is already linked to another account.");
    // a walk-in added at checkout becomes a full account; only the owner may give it a credit limit
    const full = account?.light ? { light: false, ...(owner ? { creditLimit: useLive.getState().settings.defaultCreditLimit ?? 200000 } : {}) } : {};
    // consent changes (e.g. an unsubscribe request) keep when the person last chose
    const consent = account && mkt !== !!account.marketingOptIn ? { marketingOptIn: mkt, marketingAt: serverTimestamp() } : {};
    if (account) { updateAccount(account.id, { ...clean, ...full, ...consent }, account.light ? `walk-in made a full account: ${name}` : undefined); toast("Account saved"); onSaved?.(account.id, name); }
    else { const id = createAccount(clean); toast(`${name} added`); onSaved?.(id, name); }
    onClose();
  }
  return (
    <Sheet open={open} onClose={onClose} title={account ? "Edit account" : "New account"} footer={<><Button variant="plain" onClick={onClose}>Cancel</Button><Button onClick={save}>{account ? "Save changes" : "Create account"}</Button></>}>
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" value={v.name ?? ""} onChange={(e) => set("name", e.target.value)} autoCapitalize="words" />
          <Field label="Nickname (optional)" value={v.nickname ?? ""} onChange={(e) => set("nickname", e.target.value)} />
          <Field label="Reclub name" value={v.reclubName ?? ""} onChange={(e) => set("reclubName", e.target.value)} hint="As shown on Reclub" />
          <Field label="Reclub ID" value={v.reclubHandle ?? ""} onChange={(e) => set("reclubHandle", e.target.value)} placeholder="@username" autoCapitalize="none" />
          <Field label="Phone" type="tel" inputMode="tel" value={v.phone ?? ""} onChange={(e) => set("phone", e.target.value)} placeholder="09XX XXX XXXX" />
          <Field label="Email" type="email" value={v.email ?? ""} onChange={(e) => set("email", e.target.value)} />
          <Field label="DUPR ID (optional)" value={v.duprId ?? ""} onChange={(e) => set("duprId", e.target.value)} />
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-muted">Level</legend>
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
            {[...LEVELS.map((L) => L[0]), ""].map((lv) => {
              const on = (v.level ?? "") === lv;
              return (
                <button key={lv || "none"} role="radio" aria-checked={on} onClick={() => set("level", lv || null)}
                  className={`flex min-h-14 items-center gap-3 rounded-[var(--radius-field)] border px-3 py-2 text-left ${on ? "border-accent bg-accent-soft" : "border-line"}`}>
                  <LevelChip level={lv || null} />
                  <span className="min-w-0"><span className="block font-medium">{lv || "Not set"}</span><span className="block text-[13px] text-muted">{lv ? LEVEL_HELP[lv] : "Set it later. A level is needed before check-in."}</span></span>
                </button>
              );
            })}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-muted">Plays with</legend>
          <div className="space-y-2" role="radiogroup">
            {PLAY_PREFS.map(([k, label, help]) => {
              const on = v.pref === k;
              return (
                <button key={k} role="radio" aria-checked={on} onClick={() => setV({ ...v, pref: k })}
                  className={`flex min-h-14 w-full items-start gap-3 rounded-[var(--radius-field)] border px-3 py-2.5 text-left ${on ? "border-accent bg-accent-soft" : "border-line"}`}>
                  <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 ${on ? "border-accent" : "border-border"}`}>{on ? <span className="size-2.5 rounded-full bg-accent" /> : null}</span>
                  <span><span className="block font-medium">{label}{k === "near" ? <span className="ml-2 text-[12px] font-semibold text-accent">Recommended</span> : null}</span><span className="block text-[13px] text-muted">{help}</span></span>
                </button>
              );
            })}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-muted">How did they hear about us?</legend>
          <div className="flex flex-wrap gap-1.5" role="radiogroup">
            {CUSTOMER_SOURCES.map((x) => <button key={x} role="radio" aria-checked={v.source === x} onClick={() => setV({ ...v, source: v.source === x ? null : (x as CustomerSource) })}
              className={`min-h-10 rounded-full px-3 text-[14px] ${v.source === x ? "bg-ink text-white" : "bg-fill"}`}>{x}</button>)}
          </div>
        </fieldset>
        {account ? (
          <label className="flex min-h-11 items-start gap-2.5">
            <input type="checkbox" className="mt-0.5 size-5 accent-[var(--color-accent)]" checked={mkt} onChange={(e) => setMkt(e.target.checked)} />
            <span>Marketing emails<span className="block text-[13px] text-muted">Only with the person's own consent. Untick when they ask to stop.</span></span>
          </label>
        ) : null}
        {account?.light ? <p className="text-[14px] text-muted">{account.name} was added at checkout. Saving makes this a full account{owner ? " with the default credit limit" : "; the owner sets the credit limit"}.</p> : null}
        {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
      </div>
    </Sheet>
  );
}
