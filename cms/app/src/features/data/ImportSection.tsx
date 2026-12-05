import { useMemo, useRef, useState } from "react";
import { planImport, SHEET_ORDER, todayISO, type ImportCurrent, type ImportPlan, type Row, type SheetName } from "@pm/shared";
import { Banner, Button, Icon, Select, toast } from "@pm/ui";
import { useLive } from "@/data/live";
import { useMembershipOn, useModuleActive } from "@/lib/modules";
import { downloadSkipped, downloadTemplate, readWorkbook } from "./importFile";
import { runImport, type RunResult } from "./importRun";

const NOUN: Record<SheetName, [string, string]> = { Items: ["item", "items"], Options: ["option group", "option groups"], Consignment: ["consigned item", "consigned items"], Coaches: ["coach", "coaches"], Accounts: ["account", "accounts"] };
const SHOW = 60;

function useCurrent(): ImportCurrent {
  const { products, categories, groups, consign, consignors, coaches, customers } = useLive();
  const consOn = useModuleActive("consignment"), coachOn = useModuleActive("coaches"), memOn = useMembershipOn();
  return useMemo(() => ({ products, categories, groups, consign, consignors, coaches, customers, on: { consignment: consOn, coaches: coachOn, membership: memOn } }),
    [products, categories, groups, consign, consignors, coaches, customers, consOn, coachOn, memOn]);
}

/** Settings › Data › Import venue data: template → upload → preview → import. */
export function ImportSection() {
  const cur = useCurrent();
  const file = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<"idle" | "reading" | "preview" | "running" | "done">("idle");
  const [name, setName] = useState(""), [input, setInput] = useState<Partial<Record<SheetName, Row[]>>>({}), [missing, setMissing] = useState<string[]>([]);
  const [plan, setPlan] = useState<ImportPlan | null>(null), [tab, setTab] = useState<SheetName>("Items"), [invite, setInvite] = useState(false);
  const [stepText, setStep] = useState(""), [res, setRes] = useState<RunResult | null>(null), [drag, setDrag] = useState(false), [tpl, setTpl] = useState(false);

  async function read(f: File | undefined) {
    if (!f) return;
    if (!/\.xlsx$/i.test(f.name)) return toast("Upload an Excel file (.xlsx).", "error");
    if (f.size > 5 * 1024 * 1024) return toast("That file is over 5 MB. Split it into smaller files.", "error");
    setPhase("reading"); setName(f.name);
    try {
      const { rows, missing } = await readWorkbook(f), p = planImport({ ...rows }, cur, todayISO());
      setInput(rows); setMissing(missing); setPlan(p); setInvite(false);
      setTab(SHEET_ORDER.find((s) => rows[s]?.length && !p.skipped.some((x) => x.sheet === s)) ?? "Items"); setPhase("preview");
    } catch (e) { toast(`Couldn't read that file: ${(e as Error).message}`, "error"); setPhase("idle"); }
    if (file.current) file.current.value = "";
  }
  async function go() {
    if (!plan) return;
    setPhase("running");
    const r = await runImport(plan, { sendInvites: invite }, setStep);
    setRes(r); setPhase("done");
  }
  const reset = () => { setPhase("idle"); setPlan(null); setRes(null); setInput({}); setMissing([]); };
  const tabs = plan ? SHEET_ORDER.filter((s) => input[s]?.length && !plan.skipped.some((x) => x.sheet === s)) : [];
  const total = plan ? tabs.reduce((t, s) => t + plan[s].new.length + plan[s].update.length, 0) : 0;

  return (
    <section className="mb-4 rounded-[var(--radius-card)] border border-border p-5">
      <h2 className="text-[17px] font-semibold">Import venue data</h2>
      <p className="text-[15px] text-muted">For setting up a venue. Fill in the template and upload it. Nothing is saved until you check the preview.</p>
      <input ref={file} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => void read(e.target.files?.[0])} />

      {phase === "idle" || phase === "reading" ? (
        <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); void read(e.dataTransfer.files[0]); }}
          className={`mt-4 rounded-[var(--radius-card)] border-2 border-dashed p-5 text-center ${drag ? "border-accent bg-accent-soft" : "border-border"}`}>
          <Icon name="upload_file" size={28} className="text-muted" />
          <p className="text-[15px] text-muted">{phase === "reading" ? `Reading ${name}…` : "Drop the filled template here, or"}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Button variant="tinted" busy={tpl} onClick={async () => { setTpl(true); try { await downloadTemplate(cur); } catch (e) { toast((e as Error).message, "error"); } setTpl(false); }}><Icon name="download" />Download template</Button>
            <Button busy={phase === "reading"} onClick={() => file.current?.click()}><Icon name="upload" />Upload file</Button>
          </div>
          <p className="mt-3 text-[13px] text-muted">Sheets for Items, Options, Consignment, Coaches and Accounts, already filled with what this venue has. Empty sheets are skipped. Excel files (.xlsx) only.</p>
        </div>
      ) : null}

      {phase === "preview" && plan ? (
        <div className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[15px]"><b className="font-medium">Check before importing</b><span className="block text-[13px] text-muted">{name}</span></p>
            <Button variant="plain" onClick={reset}>Choose another file</Button>
          </div>
          {missing.map((x) => <Banner key={x} kind="danger" icon="error">{x}. That sheet is skipped; use the template's headers.</Banner>)}
          {plan.skipped.map((x) => <Banner key={x.sheet} kind="warn" icon="block">Skipped: {x.reason}</Banner>)}
          {!tabs.length ? <p className="py-6 text-center text-muted">Nothing to import. Fill in at least one sheet of the template.</p> : <>
            <div className="mt-3 sm:hidden"><Select label="Sheet" value={tab} onChange={(e) => setTab(e.target.value as SheetName)}>{tabs.map((s) => <option key={s} value={s}>{s}{plan[s].errors.length ? ` · ${plan[s].errors.length} errors` : ""}</option>)}</Select></div>
            <div role="tablist" aria-label="Sheets" className="mt-3 hidden gap-1 border-b border-line sm:flex">
              {tabs.map((s) => { const e = plan[s].errors.length, n = plan[s].new.length + plan[s].update.length; return (
                <button key={s} role="tab" aria-selected={tab === s} onClick={() => setTab(s)} className={`-mb-px inline-flex min-h-11 items-center gap-1.5 border-b-2 px-3 font-medium ${tab === s ? "border-accent text-ink" : "border-transparent text-muted"}`}>
                  {s}<span className={`grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[12px] font-semibold ${e ? "bg-danger/10 text-danger" : "bg-accent-soft text-accent"}`}>{e || n}</span>
                </button>); })}
            </div>
            <SheetView s={plan[tab]} />
            {tab === "Coaches" && plan.Coaches.new.some((c) => c.email) ? (
              <label className="mt-3 flex min-h-11 items-center gap-2.5 text-[15px]"><input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={invite} onChange={(e) => setInvite(e.target.checked)} />
                Send login emails to {plan.Coaches.new.filter((c) => c.email).length} new coaches with an email</label>) : null}
            {plan.writes > 5000 ? <Banner kind="warn" icon="warning">This is about {plan.writes.toLocaleString()} saves. All venues share a daily limit, so split the file and import the rest tomorrow.</Banner> : null}
            <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
              <span className="text-[13px] text-muted">About {plan.writes.toLocaleString()} saves. Rows with errors are skipped.</span>
              {!navigator.onLine && import.meta.env.MODE !== "demo" ? <span className="text-[13px] text-danger">You're offline. Connect to import.</span> : null}
              <Button disabled={!total || (!navigator.onLine && import.meta.env.MODE !== "demo")} onClick={() => void go()}>{total ? `Import ${total.toLocaleString()} row${total > 1 ? "s" : ""}` : "Nothing to import"}</Button>
            </div>
          </>}
        </div>
      ) : null}

      {phase === "running" ? (
        <div className="mt-4"><p className="font-medium">Importing… keep this page open.</p><p className="text-[15px] text-muted">{stepText}</p></div>
      ) : null}

      {phase === "done" && res && plan ? (() => {
        const parts = SHEET_ORDER.filter((s) => res.done[s]).map((s) => `${res.done[s]} ${NOUN[s][res.done[s] === 1 ? 0 : 1]}`), sum = SHEET_ORDER.reduce((t, s) => t + (res.done[s] ?? 0), 0);
        const skipped = SHEET_ORDER.reduce((t, s) => t + plan[s].errors.length + (res.skipped[s]?.length ?? 0), 0);
        return (
          <div className="mt-4 grid gap-3">
            {res.error ? <Banner kind="danger" icon="error">{res.error}</Banner> : null}
            <Banner icon="check_circle">Imported {sum.toLocaleString()} row{sum === 1 ? "" : "s"}{parts.length ? `: ${parts.join(", ")}` : ""}.</Banner>
            {SHEET_ORDER.flatMap((s) => res.skipped[s] ?? []).slice(0, 1).map((x) => <Banner key="sk" kind="warn" icon="warning">{x.reason}</Banner>)}
            {skipped ? <p className="text-[15px]">{skipped} row{skipped > 1 ? "s were" : " was"} skipped. Fix them in the file and upload it again; rows already imported will just update.</p> : null}
            <div className="flex flex-wrap gap-2">
              {skipped ? <Button variant="tinted" onClick={() => void downloadSkipped(input, plan, res.skipped)}><Icon name="download" />Download skipped rows</Button> : null}
              <Button variant="plain" onClick={reset}>Import another file</Button>
            </div>
          </div>
        );
      })() : null}
    </section>
  );
}

function SheetView({ s }: { s: ImportPlan[SheetName] }) {
  type L = { row: number; name: string; tag: "Error" | "Note" | "Update" | "New"; text: string };
  const nm = (o: { data?: { name: string }; name?: string; productName?: string }) => o.data?.name ?? o.productName ?? o.name ?? "";
  const lines: L[] = [
    ...s.errors.map((e) => ({ row: e.row, name: e.name, tag: "Error" as const, text: e.reason })),
    ...s.notes.map((e) => ({ row: e.row, name: e.name, tag: "Note" as const, text: e.reason })),
    ...(s.update as { row: number; what: string }[]).map((o) => ({ row: o.row, name: nm(o as never), tag: "Update" as const, text: o.what })),
    ...(s.new as { row: number; what: string }[]).map((o) => ({ row: o.row, name: nm(o as never), tag: "New" as const, text: o.what })),
  ];
  const TAG = { Error: "bg-danger/10 text-danger", Note: "bg-[#FFF7ED] text-[#9A3412]", Update: "bg-[#E0E7FF] text-[#3730A3]", New: "bg-accent-soft text-accent" };
  return (
    <>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([["New", s.new.length], ["Update", s.update.length], ["Unchanged", s.same.length], ["Error", s.errors.length]] as const).map(([k, n]) => (
          <div key={k} className="rounded-[var(--radius-field)] bg-bg px-3 py-2"><div className="text-[12px] text-muted">{k}</div><div className={`num text-[20px] font-semibold ${k === "Error" && n ? "text-danger" : ""}`}>{n}</div></div>))}
      </div>
      {lines.length ? (
        <ul className="mt-3 divide-y divide-line rounded-[var(--radius-card)] border border-border">
          {lines.slice(0, SHOW).map((l, i) => (
            <li key={`${l.tag}${l.row}${i}`} className="px-3.5 py-2.5 text-[14px]">
              <div className="flex items-center justify-between gap-2"><b className="min-w-0 truncate font-medium">Row {l.row}{l.name ? ` · ${l.name}` : ""}</b><span className={`shrink-0 rounded-full px-2 py-0.5 text-[12px] font-semibold ${TAG[l.tag]}`}>{l.tag}</span></div>
              <p className={l.tag === "Error" ? "text-danger" : l.tag === "Note" ? "text-[#9A3412]" : "text-muted"}>{l.text}</p>
            </li>))}
          {lines.length > SHOW ? <li className="px-3.5 py-2.5 text-center text-[14px] text-muted">{lines.length - SHOW} more rows</li> : null}
        </ul>
      ) : <p className="py-4 text-center text-[15px] text-muted">{s.same.length ? "Everything on this sheet is already up to date." : "No rows."}</p>}
    </>
  );
}
