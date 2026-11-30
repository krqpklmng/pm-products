import { LEVELS, type Bucket, type Grade, type OpReport, type Pair, type Suggestion } from "@pm/shared";
import { Icon } from "@pm/ui";

const TZ = "Asia/Manila";
export const clock = (t: number) => new Date(t).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit", timeZone: TZ });
export const dayOf = (t: number) => new Date(t).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: TZ });
export const min = (ms: number | null | undefined) => (ms == null ? "–" : `${Math.round(ms / 60000)} min`);
export const pct = (x: number | null | undefined) => (x == null ? "–" : `${Math.round(x * 100)}%`);
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export const Section = ({ title, sub, children }: { title: string; sub?: React.ReactNode; children: React.ReactNode }) => (
  <section className="min-w-0 rounded-[var(--radius-card)] border border-border p-4"><h2 className="text-[16px] font-semibold">{title}</h2>{sub ? <p className="text-[14px] text-muted">{sub}</p> : null}<div className="mt-3">{children}</div></section>
);
export const Est = () => <span className="ml-1 whitespace-nowrap rounded bg-fill px-1 text-[11px] font-medium text-ink">est.</span>;
export const Note = ({ children }: { children: React.ReactNode }) => <p className="mt-3 text-[13px] text-muted">{children}</p>;
export const Empty = ({ children }: { children: React.ReactNode }) => <p className="py-3 text-[14px] text-muted">{children}</p>;
export const More = ({ label, children }: { label: string; children: React.ReactNode }) => <details className="mt-2"><summary className="min-h-11 cursor-pointer py-2.5 text-[14px] font-medium text-accent">{label}</summary>{children}</details>;

export function Tiles({ items }: { items: [string, React.ReactNode, string?][] }) {
  return (
    <dl className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
      {items.map(([k, v, s]) => <div key={k} className="min-w-0 rounded-[var(--radius-card)] bg-bg px-4 py-3"><dt className="text-[13px] text-muted">{k}</dt><dd><span className="num block text-[22px] font-semibold">{v}</span>{s ? <span className="block text-[12px] text-muted [overflow-wrap:anywhere]">{s}</span> : null}</dd></div>)}
    </dl>
  );
}

const ICON: Record<Suggestion["kind"], string> = { courts: "sports_tennis", levels: "leaderboard", fair: "balance", flow: "timer", people: "group" };
export function Suggestions({ list, none }: { list: Suggestion[] | null; none: string }) {
  return (
    <Section title="Suggestions">
      {list == null ? <Empty>Not enough games for suggestions yet. They need 8 players and 8 games.</Empty> : !list.length ? <Empty>{none}</Empty> : (
        <ol className="divide-y divide-line">
          {list.map((s) => <li key={s.id} className="flex gap-3 py-2.5 first:pt-0 last:pb-0"><Icon name={ICON[s.kind]} className="mt-0.5 shrink-0 text-accent" /><div className="min-w-0"><p className="font-semibold">{s.title}</p><p className="text-[14px] text-muted">{s.detail}</p></div></li>)}
        </ol>
      )}
    </Section>
  );
}

const GRADES: [Grade, string, string][] = [["even", "Even", "#15803d"], ["close", "Close", "#d97706"], ["far", "Far apart", "#b91c1c"], ["unknown", "Not graded", "#9ca3af"]];
export function GradeBar({ g }: { g: OpReport["grades"] }) {
  const all = GRADES.reduce((s, [k]) => s + g[k], 0);
  if (!all) return <Empty>No finished games.</Empty>;
  return (
    <div>
      <div className="flex h-5 gap-[2px] overflow-hidden rounded-[4px]" aria-hidden>{GRADES.filter(([k]) => g[k]).map(([k, , c]) => <div key={k} style={{ background: c, width: `${(g[k] / all) * 100}%` }} />)}</div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[14px]">{GRADES.filter(([k]) => g[k] || k !== "unknown").map(([k, l, c]) => <li key={k} className="flex items-center gap-1.5"><i className="size-2.5 rounded-sm" style={{ background: c }} />{l} <b className="num font-semibold">{g[k]}</b><span className="num text-muted">{pct(g[k] / all)}</span></li>)}</ul>
    </div>
  );
}

export function LevelTag({ level }: { level: string | null }) {
  const L = LEVELS.find((x) => x[0] === level);
  return <span className="inline-grid size-6 shrink-0 place-items-center rounded-full border border-border text-[11px] font-bold" style={L ? { background: L[3], color: L[4] } : undefined} title={level ?? "No level"}><span aria-hidden>{L ? L[1] : "?"}</span><span className="sr-only">{level ?? "No level"}</span></span>;
}

/** One measure over time. Measures stack as separate small charts, so each keeps its own scale. */
export function Bars({ label, rows, fmt, at = clock, max: cap }: { label: string; rows: { at: number; v: number | null }[]; fmt: (v: number) => string; at?: (t: number) => string; max?: number }) {
  const max = cap ?? Math.max(1, ...rows.map((r) => r.v ?? 0)), top = rows.reduce((b, r) => ((r.v ?? 0) > (b?.v ?? 0) ? r : b), rows[0]), step = Math.ceil(rows.length / 4);
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 flex justify-between gap-2 text-[13px]"><span className="font-medium">{label}</span>{top?.v ? <span className="num text-muted">highest {fmt(top.v)}, {at(top.at)}</span> : null}</figcaption>
      <div className="flex h-24 items-end gap-[2px] border-b border-border" role="img" aria-label={`${label}. ${top?.v ? `Highest ${fmt(top.v)}, ${at(top.at)}` : "Nothing recorded"}`}>
        {rows.map((r) => <div key={r.at} title={`${at(r.at)}: ${r.v == null ? "none" : fmt(r.v)}`} className="flex h-full min-w-0 flex-1 items-end hover:bg-fill"><div className="mx-auto w-full max-w-6 rounded-t-[4px] bg-accent" style={{ height: `${((r.v ?? 0) / max) * 100}%`, minHeight: r.v ? 2 : 0 }} /></div>)}
      </div>
      <div className="num flex overflow-hidden text-[11px] text-muted" aria-hidden>{rows.map((r, i) => <span key={r.at} className="w-0 flex-1 whitespace-nowrap">{i % step === 0 ? at(r.at) : ""}</span>)}</div>
    </figure>
  );
}
export function TimeCharts({ B, est }: { B: Bucket[]; est: boolean }) {
  return (
    <div className="grid gap-5">
      <Bars label="Players here" rows={B.map((b) => ({ at: b.at, v: b.players }))} fmt={(v) => plural(v, "player")} />
      <Bars label="Typical wait" rows={B.map((b) => ({ at: b.at, v: b.waitMs }))} fmt={(v) => min(v)} />
      <Bars label="Courts in use" rows={B.map((b) => ({ at: b.at, v: b.courts ? b.use : null }))} fmt={(v) => pct(v)} max={1} />
      <More label="Show as a table">
        <table className="num w-full text-left text-[13px]"><thead className="text-muted"><tr>{["Time", "Players", "Courts", "In use", "Wait"].map((h) => <th key={h} scope="col" className="py-1 font-medium">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">{B.map((b) => <tr key={b.at}><th scope="row" className="py-1 font-normal">{clock(b.at)}</th><td>{b.players}</td><td>{b.courts}{est ? <Est /> : null}</td><td>{b.courts ? pct(b.use) : "–"}</td><td>{min(b.waitMs)}</td></tr>)}</tbody></table>
      </More>
    </div>
  );
}

export function Pairs({ list, trends }: { list: Pair[]; trends?: boolean }) {
  if (!list.length) return <Empty>{trends ? "No pair has played 3 games over 2 sessions yet." : "No pair played together twice."}</Empty>;
  return (
    <ul className="divide-y divide-line">
      {list.slice(0, 10).map((p) => (
        <li key={p.a + p.b} className="flex flex-wrap items-baseline gap-x-3 py-2"><span className="min-w-0 flex-1 basis-40 font-medium [overflow-wrap:anywhere]">{p.names[0]} and {p.names[1]}{p.grouped ? <span className="ml-2 text-[12px] font-normal text-muted">grouped by staff</span> : null}</span>
          <span className="num text-[14px] text-muted"><b className="font-semibold text-ink">{plural(p.together, "game")}</b>{trends ? `, ${plural(p.sessions, "session")}` : ""}, {p.partners} as partners, {p.opponents} against</span></li>))}
    </ul>
  );
}

export const Skeleton = () => <div role="status" aria-label="Loading the report" className="grid animate-pulse gap-4"><div className="h-28 rounded-[var(--radius-card)] bg-fill" /><div className="grid grid-cols-2 gap-2 xl:grid-cols-6">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-20 rounded-[var(--radius-card)] bg-fill" />)}</div><div className="h-72 rounded-[var(--radius-card)] bg-fill" /></div>;
