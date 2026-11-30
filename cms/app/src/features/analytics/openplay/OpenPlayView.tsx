import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { buildTrends, dateKey, msOf, type OpReport, type RunDoc } from "@pm/shared";
import { Banner, Button, Icon } from "@pm/ui";
import { clearReports, dkAgo, loadReports, loadRuns } from "@/data/opReport";
import { useLive } from "@/data/live";
import { Skeleton } from "./parts";
import { SessionReport } from "./SessionReport";
import { TrendsReport } from "./TrendsReport";
import { ExportPdf, PrintHeader } from "../ExportPdf";

const RANGES = [["30", "Last 30 days"], ["60", "Last 60 days"], ["90", "Last 90 days"]] as const;
const runId = (r: RunDoc) => `${r.dateKey}_${r.session}`;
const dayLabel = (dk: string) => new Date(`${dk.slice(0, 4)}-${dk.slice(4, 6)}-${dk.slice(6, 8)}T00:00`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" });

/** Analytics > Open Play: one session, or the sessions of a range. The choice lives in the URL. */
export default function OpenPlayView() {
  const tenant = useLive((s) => s.tenant), customers = useLive((s) => s.customers);
  const [q, setQ] = useSearchParams(), [tick, setTick] = useState(0);
  const [runs, setRuns] = useState<RunDoc[] | null>(null), [R, setR] = useState<{ k: string; L: OpReport[]; at: number } | null>(null), [err, setErr] = useState("");
  const range = RANGES.find(([d]) => d === q.get("r"))?.[0] ?? null;
  useEffect(() => {
    if (!tenant) return; let on = true;
    loadRuns(tenant).then((L) => { if (on) setRuns(L); }).catch((e: Error) => { if (on) setErr(e.message); });
    return () => { on = false; };
  }, [tenant, tick]);
  const { opts, live, latest } = useMemo(() => {
    const L = [...(runs ?? [])].sort((a, b) => b.dateKey.localeCompare(a.dateKey) || (msOf(b.activatedAt) ?? 0) - (msOf(a.activatedAt) ?? 0));
    const opts = [...new Map([...L].reverse().map((r) => [runId(r), r])).values()].sort((a, b) => L.indexOf(a) - L.indexOf(b));
    const live = new Set(L.filter((r) => r.status === "active" && r.dateKey === dateKey()).map(runId));
    return { opts, live, latest: opts.find((r) => !live.has(runId(r))) ?? opts[0] };
  }, [runs]);
  const sid = range ? null : q.get("s") ?? (latest ? runId(latest) : null), day = sid?.split("_")[0] ?? null;
  const key = range ? `r${range}` : day ? `d${day}` : "";
  useEffect(() => {
    if (!tenant || !key) return; let on = true;
    setErr(""); setR(null);
    const job = range ? loadReports(tenant, dkAgo(+range - 1), dateKey()) : loadReports(tenant, day!, day!);
    job.then((L) => { if (on) setR({ k: key, L, at: Date.now() }); }).catch((e: Error) => { if (on) setErr(e.message); });
    return () => { on = false; };
  }, [tenant, key, tick, customers.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (v: string) => setQ(v.startsWith("r:") ? { view: "openplay", r: v.slice(2) } : { view: "openplay", s: v });
  const retry = () => { setErr(""); setTick((t) => t + 1); };
  const ready = R && R.k === key ? R : null, one = ready && sid ? ready.L.find((x) => x.id === sid) : null;
  const trends = useMemo(() => (ready && range ? buildTrends(ready.L, +range, ready.at) : null), [ready, range]);
  const nothing = (t: string) => <div className="py-12 text-center"><Icon name="sports_tennis" size={40} className="text-muted" /><p className="mt-2 text-muted">{t}</p></div>;
  return (
    <div>
      <PrintHeader tab="Open Play" range={range ? RANGES.find(([d]) => d === range)![1] : one ? `${dayLabel(one.dateKey)}${one.label ? `, ${one.label}` : ""}` : day ? dayLabel(day) : ""} compared={null} />
      <div className="no-print mb-4 flex items-center gap-2">
        <select aria-label="Session or period" value={range ? `r:${range}` : sid ?? ""} onChange={(e) => pick(e.target.value)} className="min-h-11 min-w-0 flex-1 rounded-[var(--radius-field)] bg-fill px-3 outline-none ring-accent focus:ring-2 sm:max-w-md">
          {!sid && !range ? <option value="" disabled>{runs ? "No sessions yet" : "Loading sessions"}</option> : null}
          <optgroup label="All sessions">{RANGES.map(([d, l]) => <option key={d} value={`r:${d}`}>{l}</option>)}</optgroup>
          <optgroup label="One session">
            {sid && !opts.some((r) => runId(r) === sid) ? <option value={sid}>{dayLabel(day!)}</option> : null}
            {opts.map((r) => <option key={runId(r)} value={runId(r)}>{dayLabel(r.dateKey)}, {r.label ?? r.session}{live.has(runId(r)) ? " (live)" : ""}</option>)}
          </optgroup>
        </select>
        <button aria-label="Refresh report" title="Refresh report" onClick={() => { clearReports(); retry(); }} className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-fill hover:text-ink"><Icon name="refresh" /></button>
        <ExportPdf />
      </div>
      {err ? <div className="grid justify-items-start gap-2"><Banner kind="danger" icon="error">Couldn't load the report: {err}</Banner><Button variant="tinted" onClick={retry}>Try again</Button></div>
        : runs && !key ? nothing("No Open Play sessions in the last 90 days. A report appears after you run one in Queuing.")
        : !ready ? <Skeleton />
        : range ? (trends!.sessions.length ? <TrendsReport t={trends!} to={ready.at} open={pick} /> : nothing("No Open Play sessions in these dates."))
        : one ? <SessionReport key={one.id} r={one} /> : nothing("Nobody checked in to this session, so there is no report.")}
    </div>
  );
}
