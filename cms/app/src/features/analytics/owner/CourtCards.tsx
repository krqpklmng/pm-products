import { hourLabel, peso, TRACKING_FROM } from "@pm/shared";
import type { OwnerData } from "@/data/ownerData";
import { Card, Empty, fmtDay, HBar } from "../parts";

const DAYS = [[1, "Mon", "Monday"], [2, "Tue", "Tuesday"], [3, "Wed", "Wednesday"], [4, "Thu", "Thursday"], [5, "Fri", "Friday"], [6, "Sat", "Saturday"], [0, "Sun", "Sunday"]] as const;
const HATCH = "repeating-linear-gradient(45deg,#e5e7eb 0 3px,#fff 3px 6px)";

export function Busiest({ d }: { d: OwnerData }) {
  const { open, booked, closed } = d.t, H = Array.from({ length: 24 }, (_, h) => h).filter((h) => DAYS.some(([w]) => open[w]![h]! > 0 || closed[w]![h]! > 0));
  return (
    <Card title="Busiest times" sub="Share of court-hours booked, by day and hour" how="Booked court-hours ÷ open court-hours for that slot, across the range. Closed hours (rain, repair) are left out.">
      {!H.length ? <Empty>No open court hours in this range.</Empty> : <>
        <div className="heat overflow-x-auto">
          <div className="grid gap-[3px] text-[11px]" style={{ gridTemplateColumns: `2.5rem repeat(${H.length}, minmax(1.75rem, 1fr))`, ["--hc" as string]: H.length }}>
            <span />{H.map((h) => <span key={h} className="text-center text-muted">{hourLabel(h).replace(" ", "").replace("M", "").toLowerCase()}</span>)}
            {DAYS.map(([w, s, long]) => [<span key={`l${w}`} className="self-center text-muted">{s}</span>, ...H.map((h) => {
              const o = open[w]![h]!, b = booked[w]![h]!, c = closed[w]![h]!, v = o ? b / o : null, p = v == null ? 0 : Math.round(v * 100);
              const label = v == null ? (c ? `${long} ${hourLabel(h)}, closed` : `${long} ${hourLabel(h)}, not open`) : `${long} ${hourLabel(h)}, ${p}% booked`;
              return <span key={`${w}-${h}`} role="img" aria-label={label} title={label} className="h-7 rounded-[4px]"
                style={{ background: v == null ? (c ? HATCH : "var(--color-fill)") : `color-mix(in srgb, #15803d ${p}%, #e8f3ec)` }} />;
            })])}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-[12px] text-muted">
          <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm" style={{ background: "#e8f3ec" }} />Quiet</span>
          <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm" style={{ background: "#15803d" }} />Full</span>
          <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm" style={{ background: HATCH }} />Closed</span>
        </div>
      </>}
    </Card>
  );
}

export function Lost({ d }: { d: OwnerData }) {
  const L = d.t.lost, rows: [string, number, string, string][] = [
    ["No-shows", L.noShow.n, `${L.noShow.n} h · ${peso(L.noShow.value)}`, "var(--color-danger)"],
    ["Late cancellations", L.late.hours, `${L.late.hours} h · ${peso(L.late.value)}`, "#d97706"],
    ["Closed: rain", L.rain, `${L.rain} h`, "#64748b"],
    ["Closed: repairs", L.repair, `${L.repair} h`, "#94a3b8"],
  ], max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <Card title="Court time lost" sub="Hours that could have earned money"
      how="Uses bookings marked No-show, Cancelled (less than 24 h before) or Declined, and schedule blocks with a closure reason. Peso value uses the court rate for that hour.">
      {rows.map(([k, h, v, c]) => <HBar key={k} label={k} share={h / max} value={v} color={c} />)}
      <h3 className="mt-3 text-[13px] font-semibold text-muted">Turned away</h3>
      <p className="text-[14px]">{L.full.n ? <>{L.full.n} {L.full.n === 1 ? "request" : "requests"} turned away because courts were full: <b className="num">{peso(L.full.value)}</b> left on the table.</> : "No requests turned away in this range."}</p>
      {d.r.from < TRACKING_FROM ? <p className="mt-2 text-[13px] text-muted">Tracking started {fmtDay(TRACKING_FROM)}.</p> : null}
    </Card>
  );
}
