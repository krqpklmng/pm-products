import { useCallback, useEffect, useState } from "react";
import { FIRESTORE_FREE, summarizeUsage, tokenTotal, type FirebaseUsage, type UsageReport } from "@pm/shared";
import { Banner, Button, Card } from "@pm/ui";
import { Empty, Page } from "../components/Layout";
import { loadUsage } from "../lib/data";
import { fmtDate, fromIsoDay } from "../lib/helpers";

const usd = (n: number) => (n > 0 && n < 0.01 ? "<$0.01" : n.toLocaleString("en-US", { style: "currency", currency: "USD" }));
const num = (n: number) => n.toLocaleString("en-US");
const compact = (n: number) => n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
const SERIES = [["output", "Output", "#15803d"], ["cacheWrite", "Cache writes", "#0a63f6"], ["cacheRead", "Cache reads", "#d97706"], ["input", "Input", "#6b7280"]] as const;
const MIN_DAYS_TO_PROJECT = 7;

export function UsagePage() {
  const [report, setReport] = useState<UsageReport | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const load = useCallback(async () => {
    setBusy(true);
    try { setReport(await loadUsage()); setError(""); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <Page title="Token monitoring" actions={<Button variant="tinted" busy={busy} onClick={() => void load()}>Refresh usage</Button>}>
      {error ? <div className="mb-4"><Banner kind="warn" icon="warning">Can't load usage: {error} Check that the Worker is deployed, then refresh.</Banner></div> : null}
      {report ? <><ClaudeUsage report={report} /><FirebaseSection rows={report.firebase} /></> : busy ? <div className="h-48 animate-pulse rounded-[var(--radius-card)] bg-fill" role="status" aria-label="Loading usage" /> : null}
    </Page>
  );
}

function ClaudeUsage({ report }: { report: UsageReport }) {
  const s = summarizeUsage(report.claude.days);
  const n = s.days.length;
  if (!n) return <Empty icon="sync" title="No Claude usage synced yet">Run <code>npm run usage:sync</code> on the computer where you use Claude Code.</Empty>;
  const recent = s.days.slice(-14);
  const peak = Math.max(...recent.map((d) => d.value.total), 0.01);
  const average = s.value.total / n;
  const types: [string, number, number][] = [
    ["Cache reads", s.counts.cacheRead, s.value.cacheRead], ["Cache writes", s.counts.cw5m + s.counts.cw1h, s.value.cacheWrite],
    ["Output", s.counts.output, s.value.output], ["Input", s.counts.input, s.value.input],
  ];
  const facts: [string, string][] = [
    ["Tokens processed", compact(tokenTotal(s.counts))], ["Claude responses", num(s.counts.req)], ["Average per active day", usd(average)],
    ...(n >= MIN_DAYS_TO_PROJECT ? [["30 active days at this pace", `${usd(average * 30)} projected`] as [string, string]] : []),
  ];
  return (
    <>
      <Card className="grid gap-6 p-6 md:grid-cols-[1.3fr_1fr]">
        <div>
          <p className="text-sm text-muted">Claude usage value at API list prices</p>
          <p className="text-[52px] font-semibold leading-tight tracking-[-0.04em] md:text-[72px]">{usd(s.value.total)}</p>
          <p className="text-sm text-muted">AI used to build PickleManage. This is not an invoice.</p>
          <p className="mt-1 text-[13px] text-muted">{fmtDate(fromIsoDay(s.days[0]!.day))} to {fmtDate(fromIsoDay(s.days[n - 1]!.day))}{report.claude.updatedAt ? `, synced ${fmtDate(report.claude.updatedAt)}` : ""}</p>
        </div>
        <dl className="grid content-center gap-3 border-line max-md:border-t max-md:pt-5 md:border-l md:pl-8">
          {facts.map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>)}
        </dl>
      </Card>
      {s.unpriced.length ? <div className="mt-4"><Banner kind="warn">Tokens from {s.unpriced.join(", ")} are counted, but have no price here and add $0 to the value.</Banner></div> : null}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Card className="p-6">
          <h2 className="text-lg font-semibold">Value by day</h2>
          <p className="mb-4 mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">{SERIES.slice(0, 3).map(([k, label, color]) => <span key={k}><i className="mr-1.5 inline-block size-2.5 rounded-[3px]" style={{ background: color }} />{label}</span>)}</p>
          <div className="grid gap-4">
            {recent.map((d) => {
              const detail = SERIES.map(([k, label]) => `${label} ${usd(d.value[k])}`).join(", ");
              return (
                <div key={d.day} tabIndex={0} title={detail} aria-label={`${d.day}: ${detail}`} role="img" className="grid grid-cols-[56px_1fr_72px] items-center gap-3 text-sm">
                  <span>{new Date(fromIsoDay(d.day)).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric" })}</span>
                  <span className="flex h-5 gap-0.5">{SERIES.filter(([k]) => d.value[k] / peak > 0.005).map(([k, , color]) => <span key={k} className="h-full last:rounded-r" style={{ background: color, width: `${(d.value[k] / peak) * 100}%` }} />)}</span>
                  <b className="num text-right font-semibold">{usd(d.value.total)}</b>
                </div>
              );
            })}
          </div>
        </Card>
        <Card className="p-6">
          <h2 className="text-lg font-semibold">Where the tokens went</h2>
          <table className="mt-3 w-full text-sm">
            <thead><tr className="border-b border-line text-muted"><th className="py-2.5 text-left font-medium">Type</th><th className="text-right font-medium">Tokens</th><th className="text-right font-medium">Value</th></tr></thead>
            <tbody>{types.map(([k, t, v]) => <tr key={k} className="border-b border-line last:border-0"><td className="py-2.5">{k}</td><td className="num text-right">{num(t)}</td><td className="num text-right">{usd(v)}</td></tr>)}</tbody>
          </table>
        </Card>
      </div>
    </>
  );
}

function FirebaseSection({ rows }: { rows: FirebaseUsage[] }) {
  return (
    <>
      <h2 className="mb-1 mt-8 text-lg font-semibold">Firebase utilization</h2>
      <p className="mb-3 text-sm text-muted">Firestore use compared with the free plan. Daily counts reset at midnight Pacific time.</p>
      <div className="grid gap-4">
        {rows.map((f) => (
          <Card key={f.projectId} className="p-6">
            <p className="font-semibold">{f.projectId}</p>
            {f.connected ? (
              <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                <Meter label="Reads today" value={f.reads} max={FIRESTORE_FREE.reads} />
                <Meter label="Writes today" value={f.writes} max={FIRESTORE_FREE.writes} />
                <Meter label="Deletes today" value={f.deletes} max={FIRESTORE_FREE.deletes} />
                <Meter label="Stored data" value={f.storedBytes} max={FIRESTORE_FREE.storedBytes} bytes />
              </div>
            ) : <p className="mt-1 text-sm text-muted">Not connected. {f.reason === "no_permission" ? "Give this project's Worker service account the Monitoring Viewer role and turn on the Cloud Monitoring API." : "Google Cloud Monitoring didn't respond. Refresh to try again."}</p>}
          </Card>
        ))}
      </div>
    </>
  );
}

function Meter({ label, value, max, bytes }: { label: string; value?: number | null; max: number; bytes?: boolean }) {
  if (value == null) return <div><p className="text-sm text-muted">{label}</p><p className="mt-1">No data reported</p></div>;
  const pct = Math.min(100, (value / max) * 100);
  const text = bytes ? `${(value / 1024 ** 2).toFixed(1)} MiB of 1 GiB` : `${num(value)} of ${num(max)}`;
  return (
    <div>
      <p className="text-sm text-muted">{label}</p><p className="mt-1 font-semibold">{text}</p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-fill" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)} aria-valuetext={text}>
        <div className={`h-full rounded-full ${pct >= 80 ? "bg-danger" : "bg-accent"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
