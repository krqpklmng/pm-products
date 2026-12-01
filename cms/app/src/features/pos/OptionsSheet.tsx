import { useMemo, useState } from "react";
import { blockedFor, groupsOf, hourLabel, isCourtRentalName, isFree, peso, runsOf, slotIds, type ChosenModifier, type LineBooking, type LineCoach, type MenuItem, type ModifierGroup } from "@pm/shared";
import { Button, Field, Sheet } from "@pm/ui";
import { CourtPicker, hoursText, todayPick, type Pick } from "@/features/bookings/CourtPicker";
import { isMgr, loadDay, nCourts, takenSets, useBK } from "@/data/bookings";
import { useLive } from "@/data/live";
import { useCoachSeries } from "@/data/coachAvail";
import { CoachPicker } from "@/features/bookings/CoachPicker";
import { coachChoices } from "@/features/bookings/coachChoices";

/** Choices for a product (or each part of a package), like coach or paddle brand. */
/** `hours` > 0: the item books court time; a date, court and start time are picked too (V1 itemSheet). */
export function OptionsSheet({ product, groups, onClose, onAdd, hours = 0, cartSlots = [] }: { product: MenuItem | null; groups: ModifierGroup[]; onClose: () => void; onAdd: (mods: ChosenModifier[], note: string | null, booking?: LineBooking, coach?: LineCoach) => void; hours?: number; cartSlots?: string[] }) {
  const parts = useMemo(() => !product ? [] : product.type === "package"
    ? (product.components ?? []).map((c) => ({ pid: c.productId, title: c.name, groups: groupsOf(c.mods, groups) })).filter((x) => x.groups.length)
    : [{ pid: product.id, title: "", groups: groupsOf(product.modifierGroupIds, groups) }], [product, groups]);
  const [sel, setSel] = useState<Record<string, string[]>>({});
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [bk, setBk] = useState<Pick>(todayPick);
  const pkgC = hours > 0 && !isCourtRentalName(product?.name);
  const multi = hours === 1 && !pkgC; // plain Court Rental: several hours may be tapped, one order line per hour
  const k = (pid: string, gid: string) => `${pid}:${gid}`;
  const chosen: ChosenModifier[] = parts.flatMap((x) => x.groups.flatMap((g) => g.options.filter((o) => sel[k(x.pid, g.id)]?.includes(o.id)).map((o) => ({ groupId: g.id, optionId: o.id, name: o.name, priceDelta: o.priceDelta, forProduct: x.pid }))));
  // coaching package: the coach comes from coach profiles (their hours and client price), not from options
  const needsCoach = !!product?.needsCoach && pkgC;
  const [coachSel, setCoachSel] = useState<string | null>(null);
  const coaches = useLive((s) => s.coaches), series = useCoachSeries(needsCoach ? null : "-");
  const day = useBK((s) => s.days[bk.date]);
  const choices = useMemo(() => needsCoach && bk.hour != null ? coachChoices({ coaches, series: series.rows, takenCoach: takenSets(bk.date, cartSlots).coach, date: bk.date, hour: bk.hour, hours, manager: isMgr() }) : [], [needsCoach, coaches, series.rows, day, bk.date, bk.hour, hours, cartSlots]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickedCoach = choices.find((c) => c.coach.id === coachSel) ?? null;
  const coachId = needsCoach ? (pickedCoach?.coach.id ?? null) : null;
  const close = () => { setSel({}); setNote(""); setErr(""); setBk(todayPick()); setCoachSel(null); onClose(); };
  const toggle = (pid: string, g: ModifierGroup, oid: string) => {
    const cur = sel[k(pid, g.id)] ?? [];
    const next = g.selection === "single" ? [oid] : cur.includes(oid) ? cur.filter((x) => x !== oid) : g.maxSelect && cur.length >= g.maxSelect ? cur : [...cur, oid];
    setSel({ ...sel, [k(pid, g.id)]: next });
    setErr("");
  };
  async function add() {
    const miss = parts.flatMap((x) => x.groups.filter((g) => g.required && !(sel[k(x.pid, g.id)] ?? []).length).map((g) => (x.title ? `${x.title}: ${g.name}` : g.name)));
    if (miss.length) return setErr(`Choose ${miss.join(", ")}.`);
    if (!hours) { onAdd(chosen, note.trim() || null); return close(); }
    if (bk.court == null) return setErr("Pick the court.");
    if (bk.hour == null) return setErr(multi ? "Pick at least one hour." : "Pick the start time.");
    if (multi) return addHours(bk.court, bk.picked ?? []);
    if (needsCoach && !pickedCoach) return setErr("Pick a coach.");
    if (pickedCoach?.state === "off" && !window.confirm(`${pickedCoach.coach.name} isn't available at this time. Book anyway?`)) return;
    await loadDay(bk.date);
    const { taken, coach } = takenSets(bk.date, cartSlots), S = useBK.getState().schedule;
    const free = (c: number) => isFree({ sch: S, taken, coachTaken: coach, override: isMgr(), date: bk.date, hour: bk.hour!, court: c, hours, coachId });
    const court = bk.court || Array.from({ length: nCourts() }, (_, i) => i + 1).find(free);
    if (!court || !free(court)) { setBk({ ...bk, hour: null }); return setErr(bk.court ? `Court ${bk.court}${coachId ? " or the coach" : ""} is already booked then. Pick another time or court.` : `No court${coachId ? " (or the coach is busy)" : ""} is free then. Pick another time.`); }
    const bl = blockedFor(S, bk.date, bk.hour, hours, court);
    if (bl && !window.confirm(`${bl} is scheduled at this time. Book anyway?`)) return;
    const when = `${new Date(`${bk.date}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })}, ${hourLabel(bk.hour)}${hours > 1 ? `–${hourLabel(bk.hour + hours)}` : ""}`;
    const booking: LineBooking = { id: crypto.randomUUID().slice(0, 12), date: bk.date, hour: bk.hour, hours, court, auto: !bk.court, kind: pkgC ? "coaching" : "rental", coachId, ...(coachId ? { coachStatus: "accepted" as const } : {}), slots: slotIds(bk.date, bk.hour, court, hours) };
    const c = pickedCoach?.coach, lineCoach: LineCoach | undefined = c ? { id: c.id, name: c.name, clientRate: c.clientRate, payRate: c.payRate, hours } : undefined;
    onAdd(chosen, [`Court ${court}, ${when}`, c ? c.name : "", note.trim()].filter(Boolean).join(". "), booking, lineCoach);
    close();
  }
  async function addHours(court: number, picked: number[]) {
    await loadDay(bk.date);
    const { taken, coach } = takenSets(bk.date, cartSlots), S = useBK.getState().schedule;
    const bad = picked.filter((h) => !isFree({ sch: S, taken, coachTaken: coach, override: isMgr(), date: bk.date, hour: h, court, hours: 1, coachId }));
    if (bad.length) {
      const left = picked.filter((h) => !bad.includes(h));
      setBk({ ...bk, hour: left[0] ?? null, picked: left });
      return setErr(`Court ${court}${coachId ? " or the coach" : ""} is already booked at ${hoursText(bad)}. Pick another time or court.`);
    }
    const bl = picked.map((h) => blockedFor(S, bk.date, h, 1, court)).find(Boolean);
    if (bl && !window.confirm(`${bl} is scheduled at ${picked.length > 1 ? "some of these times" : "this time"}. Book anyway?`)) return;
    const day = new Date(`${bk.date}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
    // Hours in a row are one booking (same id), so they show and move together.
    runsOf(new Set(picked.map((h) => `${court}:${h}`))).forEach((r) => {
      const id = crypto.randomUUID().slice(0, 12);
      for (let h = r.hour; h < r.hour + r.hours; h++)
        onAdd(chosen, [`Court ${court}, ${day}, ${hourLabel(h)}`, note.trim()].filter(Boolean).join(". "), { id, date: bk.date, hour: h, hours: 1, court, auto: false, kind: "rental", coachId, slots: slotIds(bk.date, h, court, 1) });
    });
    close();
  }
  const price = (product?.price ?? 0) + chosen.reduce((s, m) => s + m.priceDelta, 0) + (pickedCoach ? pickedCoach.coach.clientRate * hours : 0);
  const count = multi ? Math.max(1, bk.picked?.length ?? 0) : 1;
  return (
    <Sheet open={!!product} onClose={close} title={product?.name ?? ""} footer={<><Button variant="plain" onClick={close}>Cancel</Button><Button onClick={() => void add()}>Add to order, {peso(price * count)}</Button></>}>
      <div className="space-y-5">
        {parts.map((x) => (
          <div key={x.pid} className="space-y-4">
            {x.title ? <p className="font-semibold">{x.title}</p> : null}
            {x.groups.map((g) => (
              <fieldset key={g.id}>
                <legend className="mb-2 text-sm text-muted">{g.name}{g.required ? ", required" : ""}{g.selection === "multiple" ? ", choose any" : ""}</legend>
                <div className="flex flex-wrap gap-2">
                  {g.options.map((o) => {
                    const on = (sel[k(x.pid, g.id)] ?? []).includes(o.id);
                    return (
                      <button key={o.id} aria-pressed={on} onClick={() => toggle(x.pid, g, o.id)}
                        className={`min-h-11 rounded-[var(--radius-field)] px-4 text-[15px] ${on ? "bg-accent font-semibold text-white" : "bg-fill text-ink"}`}>
                        {o.name}{o.priceDelta ? ` +${peso(o.priceDelta)}` : ""}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>
        ))}
        {hours ? <CourtPicker v={bk} set={(p) => { setBk(p); setErr(""); }} hours={hours} allowAuto={pkgC} coachId={coachId} extraTaken={cartSlots} multi={multi} /> : null}
        {needsCoach && bk.hour != null ? <CoachPicker choices={choices} value={coachSel} onChange={(id) => { setCoachSel(id); setErr(""); }} hours={hours} date={bk.date} hour={bk.hour} /> : null}
        <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
      </div>
    </Sheet>
  );
}
