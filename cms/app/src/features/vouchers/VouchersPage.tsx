import { useMemo, useState } from "react";
import { doc, query, serverTimestamp, where, writeBatch } from "firebase/firestore";
import { makeVoucherCodes, peso, todayISO, voucherStatus, type Voucher } from "@pm/shared";
import { Button, Field, Icon, Segmented, Sheet, toast } from "@pm/ui";
import { auth, db } from "@/firebase/init";
import { col, ref, useLive } from "@/data/live";
import { audit } from "@/data/writes";
import { useLiveQuery } from "@/data/useQuery";
import { useTabLevel } from "@/lib/useTab";

type V = Voucher & { id: string; createdAt?: { toMillis(): number } | null; lastUsedBy?: string; lastOrderNo?: string };
interface Use { code: string | null; known: boolean; warning: string | null; player: string; session: string | null; value: number; orderNo: string; byName: string | null; createdAt?: { toMillis(): number } | null; dateKey: string }
const ST: Record<string, [string, string]> = { unused: ["Unused", "text-accent bg-accent-soft"], used: ["Used", "text-muted bg-fill"], expired: ["Expired", "text-warn bg-[color-mix(in_srgb,var(--color-warn)_12%,white)]"], void: ["Void", "text-danger bg-[color-mix(in_srgb,var(--color-danger)_10%,white)]"] };
const day = (ms?: number) => (ms ? new Date(ms).toLocaleDateString("en-PH", { month: "short", day: "numeric" }) : "");
const monthStart = () => `${todayISO().slice(0, 8)}01`;

/** Vouchers: free Open Play codes and how they were used (V1 Vouchers tab). */
export function VouchersPage() {
  const edit = useTabLevel("vc") === "edit";
  const tenant = useLive((s) => s.tenant);
  const [view, setView] = useState<"codes" | "log">("codes");
  const [q, setQ] = useState("");
  const [st, setSt] = useState("all");
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(todayISO());
  const [kinds, setKinds] = useState({ code: true, free: true });
  const [creating, setCreating] = useState(false);
  const codes = useLiveQuery<Omit<V, "id">>(tenant ? col(tenant, "vouchers") : null, [tenant]);
  const uses = useLiveQuery<Use>(tenant && view === "log" ? query(col(tenant, "voucherUses"), where("dateKey", ">=", from.replaceAll("-", "")), where("dateKey", "<=", to.replaceAll("-", ""))) : null, [tenant, view, from, to]);
  const today = todayISO(), term = q.trim().toLowerCase();

  const list = useMemo(() => codes.rows.map((v) => ({ ...v, st: voucherStatus(v, today) }))
    .filter((v) => (st === "all" || v.st === st) && (!term || v.id.toLowerCase().includes(term) || (v.label ?? "").toLowerCase().includes(term)))
    .sort((a, b) => (b.createdAt?.toMillis() ?? 9e15) - (a.createdAt?.toMillis() ?? 9e15) || a.id.localeCompare(b.id)), [codes.rows, st, term, today]);
  const found = useMemo(() => uses.rows.filter((u) => !term || [u.player, u.code, u.byName, u.orderNo].some((x) => (x ?? "").toLowerCase().includes(term)))
    .sort((a, b) => (b.createdAt?.toMillis() ?? 9e15) - (a.createdAt?.toMillis() ?? 9e15)), [uses.rows, term]);
  const log = found.filter((u) => (u.code ? kinds.code : kinds.free));
  const counts = Object.fromEntries(Object.keys(ST).map((k) => [k, codes.rows.filter((v) => voucherStatus(v, today) === k).length]));

  function voidCode(v: V) {
    if (!window.confirm(`Void voucher ${v.id}? It can't be used after this.`)) return;
    const b = writeBatch(db);
    b.update(ref(tenant!, "vouchers", v.id), { status: "void", voidedAt: serverTimestamp(), voidedBy: auth.currentUser?.uid ?? null });
    audit(b, `voucher voided: ${v.id}`, null, "voucher", "voucher", v.id);
    b.commit().catch((e: Error) => toast(`Void didn't save: ${e.message}`, "error"));
  }

  return (
    <div className="mx-auto max-w-5xl px-5 py-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented label="View" value={view} onChange={setView} options={[["codes", "Codes"], ["log", "Usage log"]]} />
        {view === "log" ? (
          <div className="flex items-center gap-2">
            <input type="date" aria-label="From" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none ring-accent focus:ring-2" />
            <span className="text-muted">to</span>
            <input type="date" aria-label="To" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none ring-accent focus:ring-2" />
          </div>
        ) : null}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={view === "log" ? "Search player, code or staff" : "Search code or label"} aria-label="Search vouchers"
          className="min-h-11 min-w-0 flex-1 rounded-[var(--radius-field)] bg-fill px-3.5 outline-none ring-accent focus:ring-2 sm:max-w-xs" />
        {view === "codes" && edit ? <Button className="ml-auto" onClick={() => setCreating(true)}><Icon name="add" />Create vouchers</Button> : null}
      </div>

      {view === "codes" ? (
        <>
          <div role="tablist" aria-label="Status" className="mb-3 flex flex-wrap gap-2">
            {[["all", "All", codes.rows.length], ...Object.entries(ST).map(([k, [n]]) => [k, n, counts[k]])].map(([k, n, c]) => (
              <button key={k as string} role="tab" aria-selected={st === k} onClick={() => setSt(k as string)}
                className={`min-h-9 rounded-full px-3.5 text-[14px] font-medium ${st === k ? "bg-ink text-white" : "bg-fill"}`}>{n} <span className="num opacity-70">{c}</span></button>
            ))}
          </div>
          <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
            {list.map((v) => (
              <li key={v.id} className="flex min-h-16 items-center gap-3 px-4 py-2">
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[15px] font-semibold tracking-wide">{v.id}</div>
                  <div className="truncate text-[13px] text-muted">
                    {[v.label, (v.maxUses ?? 1) > 1 ? `${v.uses ?? 0} of ${v.maxUses} uses` : null, v.expires ? `Expires ${v.expires}` : null, v.lastUsedBy ? `Last used by ${v.lastUsedBy}` : null].filter(Boolean).join(", ") || `Created ${day(v.createdAt?.toMillis())}`}
                  </div>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${ST[v.st]![1]}`}>{ST[v.st]![0]}</span>
                {edit && v.st === "unused" ? <button aria-label={`Void ${v.id}`} title="Void" onClick={() => voidCode(v)} className="grid size-11 place-items-center rounded-full text-muted hover:bg-fill hover:text-danger"><Icon name="block" /></button> : <span className="size-11" />}
              </li>
            ))}
            {!list.length ? <li className="p-8 text-center text-muted">{codes.loading ? "Loading…" : term || st !== "all" ? "No vouchers match." : "No vouchers yet. Create a batch for a giveaway or sponsor."}</li> : null}
          </ul>
        </>
      ) : (
        <>
          <div role="group" aria-label="Show" className="mb-2 flex flex-wrap gap-2">
            {([["code", "Voucher", found.filter((u) => u.code).length], ["free", "Free pass", found.filter((u) => !u.code).length]] as const).map(([k, n, c]) => (
              <label key={k} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-field)] bg-fill px-3.5 text-[15px] font-medium">
                <input type="checkbox" checked={kinds[k]} onChange={(e) => setKinds({ ...kinds, [k]: e.target.checked })} className="size-5 accent-[var(--color-accent)]" />{n} <span className="num text-muted">{c}</span>
              </label>
            ))}
          </div>
          <p className="mb-3 text-[15px] text-muted"><b className="num text-ink">{log.length}</b> used, <b className="num text-ink">{peso(log.reduce((s, u) => s + (u.value ?? 0), 0))}</b> covered</p>
          <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
            {log.map((u, i) => (
              <li key={i} className="flex min-h-16 items-center gap-3 px-4 py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{u.player}</div>
                  <div className="truncate text-[13px] text-muted">{[u.code ?? "Free pass, no code", u.session, `#${u.orderNo?.split("-").pop()}`, u.byName].filter(Boolean).join(", ")}</div>
                  {u.warning ? <div className="text-[13px] text-warn">{u.warning}</div> : null}
                </div>
                <div className="text-right"><div className="num font-medium">{peso(u.value ?? 0)}</div><div className="text-[13px] text-muted">{day(u.createdAt?.toMillis())}</div></div>
              </li>
            ))}
            {!log.length ? <li className="p-8 text-center text-muted">{uses.loading ? "Loading…" : !kinds.code && !kinds.free ? "Check Voucher or Free pass to see the log." : found.length || term ? "Nothing matches." : "No vouchers or free passes used on these dates."}</li> : null}
          </ul>
        </>
      )}
      {creating ? <CreateSheet existing={new Set(codes.rows.map((v) => v.id))} onClose={() => setCreating(false)} /> : null}
    </div>
  );
}

function CreateSheet({ existing, onClose }: { existing: Set<string>; onClose: () => void }) {
  const tenant = useLive((s) => s.tenant)!;
  const [n, setN] = useState(10);
  const [pre, setPre] = useState("PM");
  const [label, setLabel] = useState("");
  const [exp, setExp] = useState("");
  const [uses, setUses] = useState(1);
  const [custom, setCustom] = useState("");
  const [made, setMade] = useState<string[] | null>(null);
  const [err, setErr] = useState("");
  const c = custom.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");

  function create() {
    let list: string[];
    if (custom.trim()) { if (!c) return setErr("Use letters, numbers or dashes."); if (existing.has(c)) return setErr(`${c} already exists.`); list = [c]; }
    else list = makeVoucherCodes(pre, n, existing);
    const b = writeBatch(db);
    list.forEach((code) => b.set(doc(col(tenant, "vouchers"), code), { code, label: label.trim() || null, maxUses: uses, uses: 0, status: "unused", expires: exp || null, createdBy: auth.currentUser?.uid ?? null, createdByName: useLive.getState().staffName || null, createdAt: serverTimestamp() }));
    audit(b, `vouchers created: ${list.length} (${list[0]}${list.length > 1 ? "…" : ""})${label.trim() ? `, ${label.trim()}` : ""}`, null, "voucher", "voucher", list[0]!);
    b.commit().catch((e: Error) => toast(`Vouchers didn't save: ${e.message}`, "error"));
    setMade(list);
  }
  const Step = ({ label: l, v, set, min, max }: { label: string; v: number; set: (x: number) => void; min: number; max: number }) => (
    <div className="flex min-h-12 items-center justify-between">
      <span>{l}</span>
      <span className="flex items-center gap-1">
        <button aria-label={`Fewer: ${l}`} onClick={() => set(Math.max(min, v - 1))} className="grid size-11 place-items-center rounded-full bg-fill"><Icon name="remove" /></button>
        <b className="num w-10 text-center">{v}</b>
        <button aria-label={`More: ${l}`} onClick={() => set(Math.min(max, v + 1))} className="grid size-11 place-items-center rounded-full bg-fill"><Icon name="add" /></button>
      </span>
    </div>
  );

  if (made) return (
    <Sheet open onClose={onClose} title={`${made.length} voucher${made.length > 1 ? "s" : ""} created`}
      footer={<div className="grid gap-2">
        <Button className="w-full" onClick={() => navigator.clipboard?.writeText(made.join("\n")).then(() => toast("Codes copied"), () => toast("Copy didn't work. Select the codes instead.", "error"))}><Icon name="content_copy" />Copy codes</Button>
        <Button variant="plain" className="w-full" onClick={onClose}>Done</Button>
      </div>}>
      <textarea readOnly value={made.join("\n")} aria-label="New voucher codes" rows={Math.min(10, made.length)} className="w-full rounded-[var(--radius-field)] bg-fill p-3 font-mono text-[15px] outline-none" onFocus={(e) => e.target.select()} />
      <p className="mt-2 text-[14px] text-muted">Each code gives one free Open Play.</p>
    </Sheet>
  );
  return (
    <Sheet open onClose={onClose} title="Create vouchers"
      footer={<Button className="w-full" onClick={create}>{custom.trim() ? `Create ${c || "code"}` : `Create ${n} voucher${n > 1 ? "s" : ""}`}</Button>}>
      <p className="mb-3 text-[15px] text-muted">Each code gives one free Open Play (100% off).</p>
      <div className="grid gap-3">
        {custom.trim() ? null : <Step label="How many" v={n} set={setN} min={1} max={100} />}
        {custom.trim() ? null : <Field label="Code prefix" value={pre} maxLength={6} autoCapitalize="characters" onChange={(e) => setPre(e.target.value)} hint={`Codes look like ${pre.toUpperCase().replace(/[^A-Z0-9]/g, "") || "PM"}-7K3QX.`} />}
        <Field label="Label (optional)" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Giveaway, sponsor, birthday" />
        <Field label="Expires (optional)" type="date" value={exp} onChange={(e) => setExp(e.target.value)} />
        <Step label="Uses per code" v={uses} set={setUses} min={1} max={50} />
        <Field label="Or one custom code (optional)" value={custom} autoCapitalize="characters" onChange={(e) => { setCustom(e.target.value); setErr(""); }} placeholder="NOV-FREE" error={err || undefined} hint="If you type a custom code, only that code is created." />
      </div>
    </Sheet>
  );
}
