import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { bucketLabel, peso, type RunLine } from "@pm/shared";
import { dur, periodLabel } from "./hoursPure";
import { adjTotal, earnings } from "./runPure";
import "./payslip.css";

export interface SlipInfo { line: RunLine; status: string }

export function Payslip({ venue, start, end, draft, by, info }: { venue: string; start: string; end: string; draft: boolean; by: string; info: SlipInfo }) {
  const { line: l, status } = info, rows = earnings(l, (k) => bucketLabel(k, l.mult));
  return (
    <section className="payslip-print">
      {draft ? <div className="payslip-mark" aria-hidden>DRAFT</div> : null}
      <header className="flex items-start justify-between gap-4 border-b border-border pb-3">
        <div><h1 className="text-lg font-semibold">{venue}</h1><p className="text-sm text-muted">Payslip · {periodLabel(start, end)}, {end.slice(0, 4)}</p></div>
        <div className="text-right"><b>{l.personName}</b>{l.designation ? <p className="text-sm text-muted">{l.designation}</p> : null}</div>
      </header>
      <table className="mt-3 w-full text-sm tabular-nums">
        <thead><tr className="text-left text-muted"><th className="py-1 font-medium">Earnings</th><th className="text-right font-medium">Hours</th><th className="text-right font-medium">Rate</th><th className="text-right font-medium">Amount</th></tr></thead>
        <tbody>
          {rows.map((r) => <tr key={r.key} className="border-t border-border"><td className="py-1">{r.label}</td><td className="text-right">{dur(r.minutes)}</td><td className="text-right">{peso(r.rate)}</td><td className="text-right">{peso(r.amount)}</td></tr>)}
          <tr className="border-t border-border font-semibold"><td className="py-1">Gross pay</td><td className="text-right">{dur(l.minutes)}</td><td /><td className="text-right">{peso(l.gross)}</td></tr>
          <tr><td colSpan={4} className="pt-3 font-semibold">Adjustments</td></tr>
          {l.adjustments.length ? l.adjustments.map((a, i) => <tr key={i}><td colSpan={3}>{a.label}</td><td className="text-right">{peso(a.amount)}</td></tr>) : <tr><td colSpan={3} className="text-muted">None</td><td className="text-right">{peso(0)}</td></tr>}
          {l.adjustments.length > 1 ? <tr className="text-muted"><td colSpan={3}>Total adjustments</td><td className="text-right">{peso(adjTotal(l.adjustments))}</td></tr> : null}
          <tr><td colSpan={4} className="pt-3 font-semibold">Deductions</td></tr>
          <tr><td colSpan={3} className="text-muted">None</td><td className="text-right">{peso(0)}</td></tr>
        </tbody>
        <tfoot><tr className="border-t-2 border-ink text-base font-semibold"><td colSpan={3} className="py-2">Net pay</td><td className="text-right">{peso(l.net)}</td></tr></tfoot>
      </table>
      <div className="mt-6 flex items-end justify-between gap-4 text-xs text-muted">
        <div>{by ? <>Prepared by {by}<br /></> : null}Status: {status}</div>
        <div className="min-w-44 border-t border-ink pt-1 text-center text-ink">Received by</div>
      </div>
    </section>
  );
}

/** Prints payslips through the browser dialog. Render `node` once on the page; call `print(list)`. */
export function usePrintSlips(venue: string, start: string, end: string, draft: boolean, by: string) {
  const [list, setList] = useState<SlipInfo[] | null>(null);
  useEffect(() => {
    if (!list) return;
    const done = () => { document.body.classList.remove("print-payslips"); setList(null); };
    document.body.classList.add("print-payslips");
    window.addEventListener("afterprint", done, { once: true });
    const t = setTimeout(() => window.print(), 50);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", done); document.body.classList.remove("print-payslips"); };
  }, [list]);
  const node = list ? createPortal(<div className="payslip-root">{list.map((s) => <Payslip key={s.line.personId} venue={venue} start={start} end={end} draft={draft} by={by} info={s} />)}</div>, document.body) : null;
  return { node, print: (l: SlipInfo[]) => setList(l) };
}
