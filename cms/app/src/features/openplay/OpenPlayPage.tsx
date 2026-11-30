import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { dateKey, findAccountFor, memberPriced, opKey, todayISO, type RcPlayer } from "@pm/shared";
import { Banner, Button, Card, Icon, toast } from "@pm/ui";
import { useLive } from "@/data/live";
import { isUnpaid, listFor, loadPlayers, loadSessions, SECTIONS, startOpenPlay, useOP, type PaidDoc } from "@/data/openplay";
import { activateSession, checkIn, checkOut } from "@/data/opWrites";
import { askEndSession } from "@/features/queue/EndSessionSheet";
import { useMembershipOn } from "@/lib/modules";
import { useTabLevel } from "@/lib/useTab";
import { Avatar } from "./Avatar";
import { OpPaySheet } from "./OpPaySheet";
import { SlotSheet, payLabel, useCheckIn } from "./SlotSheet";
import { CancelSlotSheet } from "./CancelSlotSheet";
import { AddPlayerSheet } from "./AddPlayerSheet";

const ms = (t?: { toMillis(): number } | null) => t?.toMillis() ?? 0;
const time = (t?: { toMillis(): number } | null) => (t ? new Date(t.toMillis()).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" }) : "");

/** Open Play: today's Reclub sessions. Check-in list on the left, players still to pay on the right. */
export function OpenPlayPage() {
  const tenant = useLive((s) => s.tenant);
  const customers = useLive((s) => s.customers);
  const settings = useLive((s) => s.settings);
  const memberOn = useMembershipOn();
  const edit = useTabLevel("op") === "edit";
  const op = useOP();
  const [q, setQ] = useState("");
  const [pay, setPay] = useState<RcPlayer | null>(null);
  const [slot, setSlot] = useState<PaidDoc | null>(null);
  const [moving, setMoving] = useState<PaidDoc | null>(null);
  const [adding, setAdding] = useState(false);
  const [closed, setClosed] = useState<Record<string, boolean>>({ waitlisted: true, requested: true });
  const { start, sheet } = useCheckIn();

  useEffect(() => { if (tenant) startOpenPlay(tenant); }, [tenant]);
  useEffect(() => { if (op.cfg.clubUrl) void loadSessions(); }, [op.cfg.clubUrl]);

  const sess = op.sessions.find((x) => x.code === op.sel);
  const d = op.data[op.sel];
  const dk = dateKey();
  const list = useMemo(() => listFor(op.sel, op), [op.sel, op.data, op.manual]);
  const keyOf = (p: RcPlayer) => opKey(dk, op.sel, p);
  const members = useMemo(() => {
    const today = todayISO();
    return new Set(memberOn ? list.filter((p) => memberPriced(findAccountFor(customers, p), settings, today)) : []);
  }, [list, customers, settings, memberOn]);

  const term = q.trim().toLowerCase().replace(/^@/, "");
  const match = (p: { name: string; handle?: string | null }) => !term || p.name.toLowerCase().includes(term) || (p.handle ?? "").toLowerCase().includes(term);
  const slots = Object.values(op.paid).filter((p) => p.session === op.sel);
  const listed = new Set(list.map(keyOf));
  const stats = [
    ["Listed", list.length + slots.filter((p) => !listed.has(p.key)).length],
    ["Paid", slots.filter((p) => !isUnpaid(p)).length],
    ["Checked in", slots.filter((p) => p.checkedIn && !p.checkedOut).length],
    ["Unpaid", slots.filter(isUnpaid).length],
  ] as const;
  const seen = slots.filter(match);
  const waiting = seen.filter((p) => !p.checkedIn && !p.checkedOut).sort((a, b) => a.name.localeCompare(b.name));
  const inside = seen.filter((p) => p.checkedIn && !p.checkedOut).sort((a, b) => ms(a.checkedInAt) - ms(b.checkedInAt));
  const left = seen.filter((p) => p.checkedOut).sort((a, b) => ms(b.checkedOutAt) - ms(a.checkedOutAt));
  const groups = SECTIONS.map(([k, label]) => {
    const all = list.filter((p) => p.sec === k);
    return { k, label, all, todo: all.filter((p) => !op.paid[keyOf(p)] && match(p)), moved: all.filter((p) => op.paid[keyOf(p)]).length };
  }).filter((g) => g.all.length && (!term || g.todo.length));
  const active = op.active, here = active?.session === op.sel, isToday = sess?.day === dk;

  if (!op.cfg.clubUrl && op.loaded) {
    return (
      <div className="mx-auto max-w-xl px-5 py-10 text-center">
        <Icon name="sports_tennis" className="text-[44px] text-accent" />
        <h1 className="mt-2 text-[22px] font-semibold">Connect your Reclub club</h1>
        <p className="mt-1 text-muted">Open Play reads today's sessions and players from your Reclub club page. An owner adds the link once in Settings.</p>
        <Link to="/admin/a_op" className="mt-5 inline-flex min-h-11 items-center rounded-[var(--radius-btn)] bg-accent px-5 font-semibold text-white">Open Open Play settings</Link>
      </div>
    );
  }

  return (
    <div className="@container mx-auto max-w-6xl px-5 py-5">
      <div className="mb-4 flex flex-wrap items-center gap-2 @2xl:flex-nowrap">
        <select aria-label="Session" value={op.sel} disabled={!op.sessions.length} onChange={(e) => { const code = e.target.value; useOP.setState({ sel: code }); void loadPlayers(code); }}
          className="min-h-11 w-full min-w-0 text-ellipsis rounded-[var(--radius-field)] bg-fill px-3 outline-none ring-accent focus:ring-2 @2xl:w-[38%] @2xl:max-w-sm">
          {sess && sess.day >= dk ? null : <option value={op.sel}>{op.sessBusy ? "Reading Reclub…" : "No session selected"}</option>}
          {op.sessions.filter((x) => x.day >= dk).map((x) => (
            <option key={x.code} value={x.code}>{[x.day === dk ? "" : x.date ?? x.day, x.time, x.title].filter(Boolean).join(" · ")}{active?.session === x.code ? " (live)" : ""}</option>
          ))}
        </select>
        <label className="flex min-h-11 min-w-0 flex-1 basis-full items-center gap-2 rounded-[var(--radius-field)] bg-fill px-3.5 ring-accent focus-within:ring-2 @2xl:basis-0">
          <Icon name="search" className="text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search player" aria-label="Search player" className="min-w-0 flex-1 bg-transparent outline-none" />
        </label>
        {edit && sess ? <Button variant="tinted" className="flex-1 whitespace-nowrap @2xl:flex-none" onClick={() => setAdding(true)}><Icon name="person_add" /> Add player</Button> : null}
        <button aria-label="Refresh from Reclub" title="Refresh from Reclub" onClick={() => void loadSessions(true)} className="ml-auto grid size-11 shrink-0 place-items-center rounded-full hover:bg-fill">
          <Icon name="refresh" className={op.sessBusy || d?.loading ? "animate-spin" : ""} />
        </button>
      </div>

      {op.sessErr ? <Banner kind="warn" icon="cloud_off">{op.sessErr}</Banner> : null}
      {d?.error ? <Banner kind="warn" icon="cloud_off">{d.error}</Banner> : null}

      {sess ? (
        <>
          <div className="mb-4 grid grid-cols-4 gap-2">
            {stats.map(([k, v]) => (
              <div key={k} className="rounded-[var(--radius-card)] bg-bg px-3 py-2.5">
                <div className={`num text-[22px] font-semibold ${k === "Unpaid" && v ? "text-warn" : ""}`}>{v}</div>
                <div className="text-[13px] text-muted">{k}</div>
              </div>
            ))}
          </div>

          <div className="grid items-start gap-4 @2xl:grid-cols-2 @4xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <Card className="p-4">
              <h1 className="mb-3 text-[18px] font-semibold">{sess.title}</h1>
              {here ? (
                <div className="flex min-h-12 items-center gap-2 rounded-[var(--radius-btn)] bg-accent-soft py-0.5 pl-4 pr-1 font-semibold text-accent">
                  <span className="min-w-0 flex-1">Session is live</span>
                  {edit ? <button className="min-h-11 rounded-[var(--radius-field)] bg-surface px-3 text-danger" onClick={askEndSession}>End session</button> : null}
                </div>
              ) : active ? <Banner icon="info">{active.label} is the live session. End it before starting another.</Banner>
                : edit && isToday ? <Button className="min-h-12 w-full" onClick={() => { activateSession(sess); toast(`${sess.title} is live. The queue is ready.`, "ok"); }}>Activate session</Button> : null}

              <Rows title="Waiting to check in" rows={waiting} empty={term ? "No match here." : "No one yet. Record a payment to add players here."} onOpen={setSlot}
                sub={(p) => <span className={isUnpaid(p) ? "font-semibold text-warn" : "text-muted"}>{isUnpaid(p) ? "Unpaid, settle first" : payLabel(p)}</span>}
                actions={edit ? (p) => <>{isUnpaid(p)
                  ? <button onClick={() => setSlot(p)} className="min-h-11 shrink-0 rounded-[var(--radius-btn)] bg-[color-mix(in_srgb,var(--color-warn)_12%,white)] px-4 font-semibold text-warn">Settle</button>
                  : <Button variant="tinted" className="shrink-0 !px-4" onClick={() => { if (start(p)) toast(`${p.name} checked in`, "ok"); }}>Check in</Button>}<IconBtn icon="close" label="Cancel or transfer slot" name={p.name} onClick={() => setMoving(p)} /></> : undefined} />
              <Rows title="Checked in" rows={inside} empty={term ? "No match here." : "No one is checked in."} tone="bg-accent-soft" onOpen={setSlot}
                sub={(p) => <span className="text-accent">● In {time(p.checkedInAt)}{isUnpaid(p) ? <b className="font-semibold text-warn">, unpaid</b> : null}</span>}
                actions={edit ? (p) => (
                  <>
                    <IconBtn icon="logout" label="Check out" name={p.name} onClick={() => { checkOut(p, true); toast(`${p.name} checked out`, "ok"); }} />
                    <IconBtn icon="undo" label="Undo check-in" name={p.name} onClick={() => checkIn(p, false)} />
                  </>
                ) : undefined} />
              {left.length ? (
                <Rows title="Checked out" rows={left} tone="bg-bg" onOpen={setSlot} sub={(p) => <span className="text-muted">Left {time(p.checkedOutAt)}</span>}
                  actions={edit ? (p) => <IconBtn icon="undo" label="Check back in" name={p.name} onClick={() => checkOut(p, false)} /> : undefined} />
              ) : null}
            </Card>

            <div className="grid min-w-0 gap-3">
              {groups.map(({ k, label, all, todo, moved }) => {
                const isOpen = !!term || !closed[k];
                return (
                  <Card key={k} className="px-4 py-2">
                    <button onClick={() => setClosed((c) => ({ ...c, [k]: !c[k] }))} aria-expanded={isOpen} className="flex min-h-11 w-full items-center gap-2 text-left">
                      <span className="font-semibold">{label} · <span className="num">{all.length}</span></span>
                      <span className="text-[14px] text-muted">{moved ? `${moved} moved to check-in` : ""}</span>
                      <Icon name={isOpen ? "expand_less" : "expand_more"} className="ml-auto text-muted" />
                    </button>
                    {!isOpen ? null : todo.length ? (
                      <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2 pb-2 pt-1">
                        {todo.map((p, i) => (
                          <button key={`${keyOf(p)}${p.manual ?? ""}${i}`} disabled={!edit} onClick={() => setPay(p)} aria-label={edit ? `Record payment for ${p.name}` : p.name}
                            className="flex min-h-[116px] min-w-0 flex-col items-center gap-1 rounded-[var(--radius-field)] border border-border px-1.5 py-2.5 text-center text-[13px] font-medium leading-tight transition enabled:hover:bg-bg">
                            <Avatar name={p.name} src={p.avatar} size={42} />
                            <span className="mt-0.5 max-w-full break-words">{p.name}</span>
                            {members.has(p) ? <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[12px] font-semibold text-accent">Member</span> : null}
                            {k === "host" ? <span className="text-[12px] text-[var(--color-pay-voucher)]">Host</span> : null}
                            {p.guest && k !== "manual" ? <span className="text-[12px] font-normal text-muted">+1 guest</span> : null}
                          </button>
                        ))}
                      </div>
                    ) : <p className="pb-3 text-[14px] text-muted">Everyone here has moved to check-in.</p>}
                  </Card>
                );
              })}
              {!groups.length ? <p className="py-10 text-center text-muted">{d?.loading ? "Reading players from Reclub…" : term ? `No player to pay matches "${q}".` : "No players on this session yet."}</p> : null}
            </div>
          </div>
        </>
      ) : !op.sessBusy && !op.sessErr ? <p className="py-10 text-center text-muted">No upcoming sessions on your Reclub club page.</p> : null}

      {pay && sess ? <OpPaySheet player={pay} session={sess} onClose={() => setPay(null)} /> : null}
      {slot ? <SlotSheet pd={op.paid[slot.key] ?? slot} onClose={() => setSlot(null)} onMove={edit ? () => { setMoving(slot); setSlot(null); } : undefined} /> : null}
      {moving ? <CancelSlotSheet pd={op.paid[moving.key] ?? moving} onClose={() => setMoving(null)} /> : null}
      {adding ? <AddPlayerSheet session={op.sel} onClose={() => setAdding(false)} /> : null}
      {sheet}
    </div>
  );
}

function Rows({ title, rows, empty, tone = "", sub, actions, onOpen }: { title: string; rows: PaidDoc[]; empty?: string; tone?: string; sub: (p: PaidDoc) => React.ReactNode; actions?: (p: PaidDoc) => React.ReactNode; onOpen: (p: PaidDoc) => void }) {
  return (
    <section className="mt-5">
      <h2 className="mb-2 px-1 text-[15px] font-semibold">{title} <span className="num font-normal text-muted">{rows.length}</span></h2>
      {rows.length ? (
        <ul className={`divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border ${tone}`}>
          {rows.map((p) => (
            <li key={p.key} className="flex min-h-16 items-center gap-1 px-3 py-2">
              <button className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onOpen(p)}>
                <Avatar name={p.name} src={p.avatar} />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{p.name}</span>
                  <span className="block truncate text-[13px]">{sub(p)}</span>
                </span>
              </button>
              {actions?.(p)}
            </li>
          ))}
        </ul>
      ) : <p className="px-1 text-[14px] text-muted">{empty}</p>}
    </section>
  );
}

function IconBtn({ icon, label, name, onClick }: { icon: string; label: string; name: string; onClick: () => void }) {
  return <button aria-label={`${label} ${name}`} title={label} onClick={onClick} className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-black/5 hover:text-ink"><Icon name={icon} /></button>;
}
