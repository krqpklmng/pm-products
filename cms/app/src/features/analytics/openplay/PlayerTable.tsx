import { useState } from "react";
import type { OpReport, RPlayer } from "@pm/shared";
import { Icon } from "@pm/ui";
import { clock, Est, LevelTag, min, pct } from "./parts";

const left = (p: RPlayer) => (p.outKind === "live" ? "Still here" : <>{clock(p.out)}{p.outKind === "est" ? <Est /> : p.outKind === "end" ? <span className="block text-[12px] text-muted">auto, at the end</span> : p.outKind === "done" ? <span className="block text-[12px] text-muted">auto, no more games</span> : null}</>);
type Col = [key: string, label: string, sort: (p: RPlayer) => number | string, cell: (p: RPlayer) => React.ReactNode];
const ASC = ["name", "in", "out"];

/** Everyone in the session. A sortable table on wide screens, rows that open on phones. */
export function PlayerTable({ r }: { r: OpReport }) {
  const [by, setBy] = useState("long"), [desc, setDesc] = useState(true), [open, setOpen] = useState<string | null>(null), [all, setAll] = useState(false);
  const restEst = r.est.rest ? <Est /> : null;
  const C: Col[] = [
    ["in", "Arrived", (p) => p.in, (p) => clock(p.in)], ["out", "Left", (p) => p.out, left],
    ["games", "Games", (p) => p.games, (p) => p.games], ["exp", "Expected", (p) => p.expected ?? -1, (p) => <>{p.expected?.toFixed(1) ?? "–"}{p.expected == null ? null : restEst}</>],
    ["court", "On court", (p) => p.courtMs, (p) => min(p.courtMs)], ["first", "First wait", (p) => p.firstWaitMs ?? -1, (p) => min(p.firstWaitMs)], ["avg", "Average wait", (p) => p.avgWaitMs ?? -1, (p) => <>{min(p.avgWaitMs)}{p.avgWaitMs == null ? null : restEst}</>],
    ["long", "Longest wait", (p) => p.longestMs, (p) => <><span className={p.longestMs >= r.target * 60000 ? "font-semibold text-danger" : ""}>{min(p.longestMs)}</span>{restEst}{p.reason ? <span className="block text-[12px] text-muted">{p.reason}, likely</span> : null}</>],
    ["share", "Time playing", (p) => p.share ?? -1, (p) => pct(p.share)],
  ];
  const f = by === "name" ? (p: RPlayer) => p.name.toLowerCase() : C.find((c) => c[0] === by)![2];
  const L = [...r.players].sort((a, b) => { const x = f(a), y = f(b); return (x < y ? -1 : x > y ? 1 : 0) * (desc ? -1 : 1); });
  const shown = all ? L : L.slice(0, 12), pick = (k: string) => { setBy(k); setDesc(!ASC.includes(k)); };
  const th = (k: string, l: string, end?: boolean) => <th key={k} scope="col" aria-sort={by === k ? (desc ? "descending" : "ascending") : "none"} className={end ? "pl-2 text-right" : ""}><button onClick={() => (by === k ? setDesc(!desc) : pick(k))} className={`inline-flex min-h-11 items-center gap-0.5 text-[13px] ${by === k ? "font-semibold text-ink" : "font-medium text-muted hover:text-ink"}`}>{l}{by === k ? <Icon name={desc ? "arrow_downward" : "arrow_upward"} size={14} /> : null}</button></th>;
  return (
    <div className="@container">
      <table className="hidden w-full text-[14px] @4xl:table"><thead><tr className="border-b border-border text-left">{th("name", "Player")}{C.map(([k, l]) => th(k, l, true))}</tr></thead>
        <tbody className="num divide-y divide-line">{shown.map((p) => <tr key={p.key} className="align-top"><th scope="row" className="py-2.5 pr-2 text-left font-medium"><span className="flex items-center gap-2"><LevelTag level={p.level} /><span className="[overflow-wrap:anywhere]">{p.name}</span></span></th>{C.map(([k, , , cell]) => <td key={k} className="py-2.5 pl-2 text-right">{cell(p)}</td>)}</tr>)}</tbody></table>
      <div className="@4xl:hidden">
        <label className="mb-1 flex items-center gap-2 text-[14px] text-muted">Sort by
          <select value={by} onChange={(e) => pick(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 text-ink"><option value="name">Player</option>{C.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <ul className="divide-y divide-line">{shown.map((p) => (
          <li key={p.key}><button aria-expanded={open === p.key} onClick={() => setOpen(open === p.key ? null : p.key)} className="flex min-h-14 w-full items-center gap-2 py-2 text-left"><LevelTag level={p.level} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.name}</span><span className="num block text-[13px] text-muted">{p.games} game{p.games === 1 ? "" : "s"}, average wait {min(p.avgWaitMs)}, longest {min(p.longestMs)}{restEst}</span></span><Icon name={open === p.key ? "expand_less" : "expand_more"} className="text-muted" /></button>
            {open === p.key ? <dl className="num grid grid-cols-2 gap-x-4 gap-y-2 pb-3 text-[14px]">{C.map(([k, l, , cell]) => <div key={k}><dt className="text-[12px] text-muted">{l}</dt><dd>{cell(p)}</dd></div>)}</dl> : null}</li>))}</ul>
      </div>
      {L.length > 12 ? <button onClick={() => setAll(!all)} className="mt-2 min-h-11 text-[14px] font-semibold text-accent">{all ? "Show fewer players" : `Show all ${L.length} players`}</button> : null}
    </div>
  );
}
