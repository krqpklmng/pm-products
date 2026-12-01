import { hourLabel, peso } from "@pm/shared";
import type { CoachChoice } from "./coachChoices";

const nextText = (n: { date: string; hour: number } | null, date: string) => !n ? "No open hours in the next 30 days" : `Next: ${n.date === date ? "" : `${new Date(`${n.date}T00:00`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" })} `}${hourLabel(n.hour)}`;

/** Pick the coach for a coaching booking. Busy coaches can't be picked; coaches outside their hours only by managers. */
export function CoachPicker({ choices, value, onChange, hours, date, hour, dark }: { choices: CoachChoice[]; value: string | null; onChange: (id: string) => void; hours: number; date: string; hour: number; dark?: boolean }) {
  if (!choices.length) return <p className="rounded-[var(--radius-field)] bg-bg p-4 text-[15px] text-muted">No coach can be booked yet. Add coaches and their hours in Coaches.</p>;
  return (
    <fieldset>
      <legend className={`mb-2 text-sm ${dark ? "" : "text-muted"}`}>Coach for {hourLabel(hour)}</legend>
      <div className="space-y-2">
        {choices.map(({ coach: c, state, next, pickable }) => {
          const on = value === c.id;
          return (
            <button key={c.id} type="button" aria-pressed={on} disabled={!pickable} onClick={() => onChange(c.id)}
              className={`flex w-full items-center gap-3 rounded-[var(--radius-card)] border p-3 text-left disabled:cursor-not-allowed disabled:opacity-50 ${on ? "border-2 border-accent bg-accent-soft/40 p-[11px]" : "border-border"}`}>
              <span className="grid size-10 shrink-0 place-items-center rounded-full font-semibold text-white" style={{ background: c.color }}>{c.name.replace(/^coach\s+/i, "").slice(0, 1).toUpperCase()}</span>
              <span className="min-w-0 flex-1"><b className="block truncate font-medium">{c.name}</b>
                <span className={`block truncate text-[13px] ${state === "free" ? "text-muted" : "text-warn"}`}>{state === "free" ? c.intro || "Free at this time" : state === "busy" ? `Booked at ${hourLabel(hour)}. ${nextText(next, date)}` : `Not in their hours. ${nextText(next, date)}`}</span></span>
              <span className="text-right"><b className="num block">{peso(c.clientRate * hours)}</b><span className="text-[12px] text-muted">{hours > 1 ? `${hours} hrs` : "per hour"}</span></span>
            </button>);
        })}
      </div>
    </fieldset>
  );
}
