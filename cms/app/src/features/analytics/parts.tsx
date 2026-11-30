/** Shared pieces of the Analytics tabs (Business Owner, Investors, Growth). */
import { Link } from "react-router";
import { moduleState } from "@pm/shared";
import { useSession } from "@/stores/session";
export { Skeleton, Est } from "./openplay/parts";

/** Drill-down targets: Admin › Orders and Admin › Expenses, opened on the same dates. */
export const ordersUrl = (r: { from: string; to: string }, x: { status?: "void" | "discount"; q?: string } = {}) =>
  `/admin/a_ord?from=${r.from}&to=${r.to}${x.status ? `&status=${x.status}` : ""}${x.q ? `&q=${encodeURIComponent(x.q)}` : ""}`;
export const expensesUrl = (r: { from: string; to: string }, cat?: string) => `/admin/a_exp?from=${r.from}&to=${r.to}${cat ? `&cat=${encodeURIComponent(cat)}` : ""}`;
/** Expenses links only show when the venue has the Expenses module. */
export const useExpensesOn = () => { const lic = useSession((s) => s.license), now = useSession((s) => s.now); return moduleState(lic, "expenses", now) !== "absent"; };
/** A number that opens the list behind it. `to` null renders the plain number. */
export const Drill = ({ to, label, children, className = "" }: { to: string | null; label: string; children: React.ReactNode; className?: string }) =>
  to ? <Link to={to} aria-label={label} className={`num inline-flex min-h-11 items-center underline decoration-dotted underline-offset-4 hover:text-accent ${className}`}>{children}</Link> : <span className={`num ${className}`}>{children}</span>;

export const How = ({ children }: { children: React.ReactNode }) => (
  <details className="how mt-3 text-[13px] text-muted"><summary className="min-h-11 cursor-pointer py-2.5 font-medium text-accent">How it's counted</summary><p>{children}</p></details>
);
export function Card({ title, sub, how, children, className = "" }: { title: React.ReactNode; sub?: React.ReactNode; how?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`an-card min-w-0 rounded-[var(--radius-card)] border border-border p-4 ${className}`}>
      <h2 className="text-[16px] font-semibold">{title}</h2>{sub ? <p className="text-[14px] text-muted">{sub}</p> : null}
      <div className="mt-3">{children}</div>
      {how ? <How>{how}</How> : null}
    </section>
  );
}
export const Kpi = ({ label, value, notes }: { label: string; value: React.ReactNode; notes?: React.ReactNode }) => (
  <div className="an-card min-w-0 rounded-[var(--radius-card)] bg-bg px-4 py-3"><div className="text-[13px] text-muted">{label}</div><div className="num text-[20px] font-semibold [overflow-wrap:anywhere] sm:text-[24px]">{value}</div>{notes ? <div className="text-[12px] text-muted">{notes}</div> : null}</div>
);
/** ▲ / ▼ change. `pct`: a ratio (0.12 = 12%); `pts`: percentage points. "—" when there's nothing to compare with. */
export function Delta({ v, unit = "pct" }: { v: number | null; unit?: "pct" | "pts" }) {
  if (v == null || !isFinite(v)) return <span>—</span>;
  const n = Math.round(unit === "pct" ? v * 100 : v), up = n >= 0;
  return <span className={up ? "text-accent" : "text-danger"}>{up ? "▲" : "▼"} {Math.abs(n)}{unit === "pct" ? "%" : " pts"}</span>;
}
export const HBar = ({ label, share, value, color }: { label: React.ReactNode; share: number; value: React.ReactNode; color: string }) => (
  <div className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 py-1.5 text-[14px]">
    <span className="truncate">{label}</span>
    <div className="h-2.5 overflow-hidden rounded-full bg-fill"><i className="block h-full rounded-full" style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%`, background: color }} /></div>
    <span className="num text-right">{value}</span>
  </div>
);
export const Stack = ({ parts }: { parts: { key: string; share: number; color: string }[] }) => (
  <div className="flex h-4 overflow-hidden rounded-full bg-fill" aria-hidden>{parts.map((p) => <i key={p.key} style={{ flex: p.share, background: p.color }} />)}</div>
);
export const Row = ({ left, right }: { left: React.ReactNode; right: React.ReactNode }) => <div className="flex items-center justify-between gap-3 py-1.5 text-[14px]"><span className="min-w-0">{left}</span><span className="num shrink-0 text-right">{right}</span></div>;
export const Empty = ({ children }: { children: React.ReactNode }) => <p className="py-2 text-[14px] text-muted">{children}</p>;

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const parts = (d: string) => ({ y: d.slice(0, 4), m: MON[+d.slice(5, 7) - 1]!, d: String(+d.slice(8, 10)) });
/** "Nov 26, 2026" */
export const fmtDay = (d: string) => { const p = parts(d); return `${p.m} ${p.d}, ${p.y}`; };
/** "Nov 1 – 26, 2026", "Oct 6 – Nov 2, 2026", "Dec 20, 2025 – Jan 3, 2026", "Nov 26, 2026". */
export function fmtRange(r: { from: string; to: string }) {
  if (r.from === r.to) return fmtDay(r.from);
  const a = parts(r.from), b = parts(r.to);
  if (a.y !== b.y) return `${fmtDay(r.from)} – ${fmtDay(r.to)}`;
  return a.m === b.m ? `${a.m} ${a.d} – ${b.d}, ${b.y}` : `${a.m} ${a.d} – ${b.m} ${b.d}, ${b.y}`;
}
/** Last year's label: "Nov 2025" when it sits in one month, else the dates. */
export const fmtYearAgo = (r: { from: string; to: string }) => (r.from.slice(0, 7) === r.to.slice(0, 7) ? `${parts(r.from).m} ${r.from.slice(0, 4)}` : fmtRange(r));
export const pctStr = (x: number | null) => (x == null ? "—" : `${Math.round(x * 100)}%`);
/** "Nov 2026", or "Nov" with `short`. */
export const fmtMonth = (ym: string, short = false) => `${MON[+ym.slice(5, 7) - 1]}${short ? "" : ` ${ym.slice(0, 4)}`}`;
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** "Thu Nov 13" */
export const fmtWeekday = (d: string) => `${WD[new Date(`${d}T00:00:00Z`).getUTCDay()]} ${MON[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}`;
/** ₱1.28M, ₱486k, ₱950 */
export const pesoShort = (c: number) => { const p = c / 100, a = Math.abs(p), s = p < 0 ? "−" : ""; return a >= 1e6 ? `${s}₱${(a / 1e6).toFixed(2)}M` : a >= 1e4 ? `${s}₱${Math.round(a / 1000)}k` : `${s}₱${Math.round(a).toLocaleString("en-US")}`; };
/** A progress bar; `mark` draws a thin line at that share (a goal or a break-even point). */
export const Prog = ({ share, mark, color = "var(--color-accent)", label }: { share: number; mark?: number | null; color?: string; label: string }) => (
  <div role="img" aria-label={label} className="relative my-2 h-2.5 rounded-full bg-fill">
    <i className="block h-full rounded-full" style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%`, background: color }} />
    {mark != null ? <b className="absolute -top-1 h-4.5 w-0.5 bg-ink" style={{ left: `${Math.max(0, Math.min(1, mark)) * 100}%` }} /> : null}
  </div>
);
/** Vertical bars: one column per item, a value label above and a short label below. `inner` is a darker bar inside (profit in income). `goal` is a line across, as a share of the max.
 *  A column with `to` is a link to the list behind it (its title is the link's name). */
export function Cols({ items, height = 160, goal, label }: { items: { key: string; label: string; value: number; inner?: number; top?: React.ReactNode; color?: string; title: string; to?: string }[]; height?: number; goal?: number | null; label: string }) {
  const max = Math.max(1, ...items.map((x) => x.value), goal ?? 0), links = items.some((x) => x.to);
  const col = "flex h-full min-w-0 flex-1 flex-col items-center justify-end";
  return (
    <div role={links ? "group" : "img"} aria-label={label} className="relative overflow-x-auto">
      <div className="flex items-end gap-1" style={{ height, minWidth: items.length * 20 }}>
        {items.map((x) => {
          const body = <>
            <span className="num pb-0.5 text-[10px] text-muted">{x.top}</span>
            <div className="relative w-full overflow-hidden rounded-t-[4px]" style={{ height: `${(Math.max(0, x.value) / max) * 70}%`, background: x.color ?? "#cbd5e1" }}>
              {x.inner && x.inner > 0 ? <i className="absolute inset-x-0 bottom-0 block bg-ink" style={{ height: `${Math.min(1, x.inner / Math.max(1, x.value)) * 100}%` }} /> : null}
            </div>
            <span className="pt-1 text-[10px] text-muted">{x.label}</span>
          </>;
          return x.to ? <Link key={x.key} to={x.to} title={x.title} aria-label={`${x.title}. See the orders`} className={`${col} rounded-sm hover:bg-fill focus-visible:outline-2 focus-visible:outline-accent`}>{body}</Link>
            : <div key={x.key} title={x.title} className={col}>{body}</div>;
        })}
      </div>
      {goal != null ? <b className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-accent" style={{ bottom: `calc(19px + ${((goal / max) * 70 * height) / 100}px)` }} /> : null}
    </div>
  );
}
