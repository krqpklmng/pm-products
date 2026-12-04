import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { GROUP_COLORS, gameClock, groupColors, recallPlan, type RecallMode, PLAY_PREFS, waitMin, type QMatch, type QPlayer } from "@pm/shared";
import { Banner, Button, Card, Icon, Sheet } from "@pm/ui";
import { useLive } from "@/data/live";
import { startOpenPlay, useOP } from "@/data/openplay";
import { call, callAgain, courts, courtsOf, manualMatch, moveCourt, recall, doneNow, discard, group, isLeader, leaderBusy, LEADER_TTL, players, setStatus, settingsOf, shortOf, start, stopMatchmaking, takeLead, uncall, ungroup } from "@/data/queueWrites";
import { useTvSettings } from "@/data/tv";
import { useTabLevel } from "@/lib/useTab";
import { Avatar } from "@/features/openplay/Avatar";
import { askEndSession } from "./EndSessionSheet";
import { LevelBadge } from "./LevelBadge";
import { ReplaceSheet } from "./ReplaceSheet";
import { TvSettingsSheet } from "./TvSettingsSheet";
import { LevelPrefSheet, PlayerSheet, SettingsSheet, statusLabel } from "./QueueSheets";
import { mmss, useNow } from "./useNow";
import { endGame, WinnerSheet } from "./WinnerSheet";
import { StandingsSheet } from "./StandingsSheet";

type Filter = "all" | "wait" | "done" | "away" | "nolv" | "left";

/** Queuing: courts, matches lined up, and the players of the live Open Play session (V1 Queuing tab). */
export function QueuePage() {
  const tenant = useLive((s) => s.tenant);
  useLive((s) => s.customers);
  const edit = useTabLevel("qu") === "edit";
  const op = useOP();
  const now = useNow(1000);
  const [fil, setFil] = useState<Filter>("all");
  const [sel, setSel] = useState<string[] | null>(null);
  const [standOpen, setStandOpen] = useState(false);
  const [mk, setMk] = useState(false); // sel is picking a manual match, not a group
  const [rc, setRc] = useState(false);
  const [open, setOpen] = useState<QPlayer | null>(null);
  const [lvl, setLvl] = useState<QPlayer | null>(null);
  const [stopping, setStopping] = useState(false);
  const [cfg, setCfg] = useState(false);
  const [rep, setRep] = useState<{ m: QMatch; p: QPlayer } | null>(null);
  const [tvOpen, setTvOpen] = useState(false);
  const tv = useTvSettings(tenant);
  const [log, setLog] = useState(false);
  const [pick, setPick] = useState<{ from: number } | { m: QMatch } | null>(null);
  useEffect(() => { if (tenant) startOpenPlay(tenant); }, [tenant]);
  const a = op.active;
  // Like V1: the first editor to open the queue runs it when nobody else is.
  useEffect(() => { if (a && edit && !(a.leader && Date.now() - (a.leader.at ?? 0) < LEADER_TTL)) takeLead(); }, [a?.id, edit]); // eslint-disable-line react-hooks/exhaustive-deps

  const P = useMemo(() => players(now), [op.paid, op.queue, a, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = op.matches.filter((m) => m.sessionId === a?.id && ["ready", "called", "playing"].includes(m.status));
  const onCourt = new Set(act.filter((m) => m.status !== "ready").flatMap((m) => [...m.team1, ...m.team2]));
  const inMatch = new Set(act.flatMap((m) => [...m.team1, ...m.team2]));
  const ready = act.filter((m) => m.status === "ready").sort((x, y) => x.formedAt - y.formedAt);
  const stopped = !!a?.stoppedAt, S = settingsOf(), cs = courtsOf(), lead = isLeader(now), other = leaderBusy(now);
  const pm = Object.fromEntries(P.map((p) => [p.key, p]));
  const F: Record<Filter, [string, (p: QPlayer) => boolean]> = {
    all: ["All", (p) => p.status !== "left"], wait: ["Waiting", (p) => p.status === "available" && !inMatch.has(p.key) && !stopped],
    done: ["Done", (p) => stopped && doneNow(p)],
    away: ["Rest / Hold", (p) => p.status === "rest" || p.status === "hold"], nolv: ["No level", (p) => !p.lv && p.status !== "left"], left: ["Left", (p) => p.status === "left"],
  };
  const tab: Filter = fil === (stopped ? "wait" : "done") ? "all" : fil, shown = P.filter(F[tab][1]);
  const idleN = P.filter((p) => p.status === "available" && !inMatch.has(p.key)).length, readyOk = ready.some((m) => !shortOf(m, P).length);
  // Group members sit together, where the longest-waiting member is in line (V1).
  const gc = groupColors(P), gcol = (p: QPlayer) => ({ ["--gc" as string]: GROUP_COLORS[gc[p.pairId!]!] });
  const blocks = shown.flatMap((p) => { if (!p.pairId) return [[p]]; const mem = shown.filter((x) => x.pairId === p.pairId); return mem[0] === p ? [mem] : []; });

  if (!a) {
    return (
      <div className="mx-auto max-w-xl px-5 py-12 text-center">
        <Icon name="format_list_numbered" className="text-[44px] text-accent" />
        <h1 className="mt-2 text-[22px] font-semibold">No live session</h1>
        <p className="mt-1 text-muted">Start today's session in Open Play. Checked-in players join the queue automatically.</p>
        <Link to="/pos/op" className="mt-5 inline-flex min-h-11 items-center rounded-[var(--radius-btn)] bg-accent px-5 font-semibold text-white">Go to Open Play</Link>
      </div>
    );
  }
  const iconBtn = "grid h-11 w-8 shrink-0 place-items-center rounded-[10px] text-muted hover:bg-fill hover:text-ink";
  const pref = (p: QPlayer) => PLAY_PREFS.find(([k]) => k === p.pref)?.[1] ?? "";
  const line = (m: QMatch, k: string) => {
    const p = pm[k], gone = stopped && shortOf(m, P).includes(k);
    return (
      <div key={k} title={p?.pairId ? `Group of ${p.gs}` : undefined} style={p?.pairId ? gcol(p) : undefined}
        className={`flex min-h-11 items-center gap-2 border-l-4 pl-2 ${p?.pairId ? "border-[var(--gc)] bg-[color-mix(in_srgb,var(--gc)_7%,transparent)]" : "border-transparent"}`}>
        <Avatar name={p?.name ?? "?"} src={p?.avatar} size={32} />
        <span className="min-w-0 flex-1 text-[15px] font-medium leading-tight [overflow-wrap:anywhere]">{p?.name ?? "?"}{p?.lastGame && p.status === "available" ? <span className="ml-1.5 inline-block rounded-full bg-[#fef3c7] px-2 py-px align-[2px] text-[12px] font-semibold whitespace-nowrap text-[#92400e]">Last game</span> : null}{gone ? <span className="block text-[12px] font-semibold text-danger">{p && p.status !== "available" ? statusLabel(p) : p ? "On another court" : "Not checked in"}</span> : null}{p?.pairId ? <span className="sr-only">, in a group of {p.gs}</span> : null}</span>
        <LevelBadge level={p?.level} />
        {edit && p?.cid ? <button className={iconBtn} aria-label={`Change level of ${p.name}`} title="Change level" onClick={() => setLvl(p)}><Icon name="edit" size={18} /></button> : null}
        {edit && (p || gone) && m.status !== "playing" ? <button className={iconBtn} aria-label={`Replace ${p?.name ?? "missing player"}`} title="Replace player" onClick={() => setRep({ m, p: p ?? ({ key: k, name: "missing player" } as QPlayer) })}><Icon name="swap_horiz" size={20} /></button> : null}
      </div>
    );
  };
  const row = (p: QPlayer) => {
    const w = Math.floor(waitMin(p, now)), here = onCourt.has(p.key), busy = inMatch.has(p.key), picked = sel?.includes(p.key), done = stopped && doneNow(p), waits = p.status === "available" && !busy;
    const mini = (label: string, onClick: () => void) => <button key={label} aria-label={`${label}, ${p.name}`} onClick={onClick} className="min-h-10 rounded-[var(--radius-field)] bg-fill px-2.5 text-[13px] font-medium hover:brightness-95">{label}</button>;
    return (
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 py-2 ${picked ? "bg-accent-soft" : ""}`}>
        <button disabled={!edit || (mk && !picked && (busy || p.status === "left" || sel!.length >= 4))} onClick={() => (sel ? setSel(picked ? sel.filter((k) => k !== p.key) : [...sel, p.key].slice(-4)) : setOpen(p))} aria-pressed={sel ? !!picked : undefined} className="flex min-h-11 min-w-0 flex-[1_1_190px] items-center gap-3 text-left">
          {sel && mk ? <span aria-hidden className={`num grid size-6 shrink-0 place-items-center rounded-full border-2 text-[13px] font-bold ${picked ? "border-accent bg-accent text-white" : "border-[#c7cbd1]"}`}>{picked ? sel.indexOf(p.key) + 1 : ""}</span>
            : sel ? <Icon name={picked ? "check_circle" : "radio_button_unchecked"} className={picked ? "text-accent" : "text-muted"} /> : null}
          <Avatar name={p.name} src={p.avatar} size={42} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5"><span className="truncate font-medium">{p.name}</span>{p.lastGame && p.status === "available" ? <span className="inline-block rounded-full bg-[#fef3c7] px-2 py-px align-[2px] text-[12px] font-semibold whitespace-nowrap text-[#92400e]">Last game</span> : null}<LevelBadge level={p.level} /></span>
            <span className="block text-[13px] text-muted">{here ? "On court" : busy ? "Up next" : done ? "Done" : statusLabel(p)} · {p.games} game{p.games === 1 ? "" : "s"}
              {waits && !done ? <span className={`num ${w >= S.STARVE_MIN ? "font-semibold text-danger" : ""}`}> · wait {w}m</span> : null}{p.level ? ` · ${pref(p)}` : <b className="font-semibold text-danger"> · No level</b>}</span>
          </span>
        </button>
        {edit && !sel ? (
          <span className="ml-auto flex flex-wrap items-center gap-1">
            {!p.level && p.cid ? mini("Add level", () => setLvl(p)) : null}
            {done ? mini("Left", () => setStatus(p.key, "left")) : waits ? [mini("Hold", () => setStatus(p.key, "hold")), mini("Rest", () => setStatus(p.key, "rest")), p.pairId ? null : mini("Group", () => setSel([p.key])), mini("Left", () => setStatus(p.key, "left"))]
              : p.status !== "available" ? mini("Back in queue", () => setStatus(p.key, "back")) : null}
            {p.level && p.cid ? <button className={iconBtn} aria-label={`Change level of ${p.name}`} title="Change level" onClick={() => setLvl(p)}><Icon name="edit" size={18} /></button> : null}
          </span>
        ) : null}
      </div>
    );
  };
  const lineup = (m: QMatch) => <>{m.team1.map((k) => line(m, k))}{m.noTeams ? null : <div className="text-center text-[12px] leading-none text-muted">vs</div>}{m.team2.map((k) => line(m, k))}</>;
  const wider = (m: QMatch) => m.tier === 2 ? <span className="rounded-full bg-[color-mix(in_srgb,var(--color-warn)_12%,white)] px-2 py-0.5 text-[12px] font-semibold text-warn">Wider levels</span> : null;
  const needs = (m: QMatch) => shortOf(m, P).length ? <span className="rounded-full bg-[color-mix(in_srgb,var(--color-danger)_10%,white)] px-2 py-0.5 text-[12px] font-semibold text-danger">Needs a player</span> : null;
  const onC = (n: number) => act.find((x) => x.court === n && x.status !== "ready");
  const freeN = cs.filter((c) => c.open && !c.closing && !onC(c.n)).map((c) => c.n);
  const who = (x: QMatch) => `${[...x.team1, ...x.team2].slice(0, 2).map((k) => pm[k]?.name ?? "?").join(", ")} · ${x.status === "playing" ? mmss(now - (x.startedAt ?? now)) : "Called"}`;
  const grid = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,232px),1fr))] gap-3";
  const ctl = "inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-btn)] bg-fill px-3.5 text-[15px] font-medium hover:brightness-95";

  return (
    <div className="@container mx-auto max-w-[1500px] px-5 py-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-[1_1_240px]">
          <h1 className="truncate text-[20px] font-semibold">{a.label}</h1>
          <p className="num text-[14px] text-muted">{onCourt.size} on court · {stopped ? `${P.filter(F.done[1]).length} done` : `${P.filter(F.wait[1]).length} waiting`} · {P.filter(F.away[1]).length} away</p>
        </div>
        {edit && !lead ? <Button onClick={takeLead}><Icon name="play_circle" />{other ? "Take over queue" : "Run queue"}</Button> : null}
        {lead ? <span className="flex min-h-11 items-center gap-1.5 rounded-[var(--radius-btn)] bg-accent-soft px-3.5 text-[14px] font-semibold text-accent"><span className="size-2 animate-pulse rounded-full bg-accent" />This device runs the queue</span> : null}
        {edit ? (
          <span className="flex items-center rounded-[var(--radius-btn)] bg-fill">
            <button aria-label="Close a court" title="Close a court" onClick={() => courts(-1)} className="grid size-11 place-items-center rounded-[var(--radius-btn)] hover:bg-black/5"><Icon name="remove" /></button>
            <span className="num px-1 text-[15px] font-medium">{cs.filter((c) => c.open && !c.closing).length} courts</span>
            <button aria-label="Add a court" title="Add a court" onClick={() => courts(1)} className="grid size-11 place-items-center rounded-[var(--radius-btn)] hover:bg-black/5"><Icon name="add" /></button>
          </span>
        ) : null}
        <a href={`/${tenant}/display`} target="_blank" rel="noreferrer" className={ctl}><Icon name="tv" size={20} />TV display</a>
        {edit ? <button onClick={() => setTvOpen(true)} disabled={!tv} className={ctl}><Icon name="settings" size={20} />TV settings</button> : null}
        {op.cfg.recordResults ? <button onClick={() => setStandOpen(true)} className={ctl}><Icon name="leaderboard" size={20} />Standings</button> : null}
        {edit ? <button aria-label="Queue settings" title="Queue settings" onClick={() => setCfg(true)} className={ctl}><Icon name="tune" size={20} />{S.GAME_MODE === "timed" ? `${S.CAP_MIN} min` : "Open games"}</button> : null}
        {edit ? <button onClick={askEndSession} className={`${ctl} text-danger`}><Icon name="stop_circle" size={20} />End session</button> : null}
      </div>
      {other && !lead ? <Banner icon="devices">{other} is running the queue. Matches form on that device.</Banner> : null}

      <div className="grid items-start gap-4 @4xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          <Card className="p-4">
            <h2 className="mb-3 text-[17px] font-semibold">Courts</h2>
            <div className={grid}>
              {cs.filter((c) => c.open).map((c) => {
                const m = act.find((x) => x.court === c.n && x.status !== "ready");
                return <CourtCard key={c.n} n={c.n} closing={!!c.closing} m={m} now={now} edit={edit} onMove={() => setPick({ from: c.n })} hasReady={readyOk} blocked={!!m && !!shortOf(m, P).length} cap={S.CAP_MIN}>{m ? <>{lineup(m)}{needs(m)}{wider(m)}</> : null}</CourtCard>;
              })}
            </div>
          </Card>
          <Card className="p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2"><h2 className="mr-auto text-[17px] font-semibold">{stopped ? "Last games" : "Next matches"}</h2>
              {edit && stopped ? <>
                <button onClick={() => { setMk(true); setSel([]); }} className={ctl}><Icon name="group_add" size={20} />Make a match</button>
                <button onClick={() => setRc(true)} className={ctl}><Icon name="undo" size={20} />Cancel or recall</button>
              </> : null}
              {edit && lead ? stopped ? <Button variant="tinted" className="!px-4" onClick={() => stopMatchmaking(false)}><Icon name="play_arrow" />Resume matchmaking</Button>
                : <button onClick={() => setStopping(true)} className={ctl}><Icon name="pause_circle" size={20} />Stop matchmaking</button> : null}</div>
            {stopped && act.length ? <div className="mb-3"><Banner icon="info">Matchmaking is stopped. The games below finish and no new ones are made.</Banner></div> : null}
            {ready.length ? (
              <div className={grid}>
                {ready.map((m, i) => {
                  return (
                    <div key={m.id} className="flex min-w-0 flex-col rounded-[14px] border-[1.5px] border-border p-3">
                      <div className="mb-1 flex min-h-11 items-center gap-2 font-semibold"><span>Next #{i + 1}</span>{m.manual ? <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[12px] font-semibold text-accent">Manual</span> : null}{needs(m)}{wider(m)}
                        {edit ? <button onClick={() => discard(m)} className="ml-auto min-h-11 rounded-[var(--radius-field)] px-3 text-[13px] font-medium text-muted hover:bg-fill hover:text-ink">Discard</button> : null}</div>
                      {lineup(m)}
                      {edit && !shortOf(m, P).length ? <Button variant="tinted" className="mt-2" disabled={!freeN.length} onClick={() => setPick({ m })}>{freeN.length ? <>Assign to court<Icon name="expand_more" size={20} /></> : "No free court"}</Button> : null}
                    </div>
                  );
                })}
              </div>
            ) : stopped && !act.length ? (
              <div className="flex flex-wrap items-center gap-3 rounded-[14px] bg-accent-soft p-4"><p className="mr-auto font-semibold text-accent">All games are done</p>{edit ? <Button variant="danger" onClick={askEndSession}>End session</Button> : null}</div>
            ) : stopped ? <p className="text-muted">No more matches lined up. Games on court are still finishing.</p>
              : <p className="text-muted">{P.filter((p) => p.status === "available" && p.lv && !inMatch.has(p.key)).length < 4 ? "Matches form when 4 players with levels are waiting." : !lead ? "Waiting for the queue device." : cs.some((c) => c.open && !c.closing && !act.some((x) => x.court === c.n && x.status !== "ready")) ? "The players waiting can't be matched yet. Check for Same level only, or Beginner with Advanced." : "The next match forms when a court is about to be free, so the same players aren't lined up again."}</p>}
          </Card>
        </div>

        <Card className="min-w-0 p-4">
          <h2 className="mb-3 text-[17px] font-semibold">Players · <span className="num">{P.filter(F.all[1]).length}</span></h2>
          <div role="tablist" aria-label="Players" className="mb-2 flex flex-wrap gap-1.5">
            {(Object.keys(F) as Filter[]).filter((k) => (k === "done" ? stopped : k === "wait" ? !stopped : true)).map((k) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setFil(k)} className={`min-h-10 rounded-full px-3.5 text-[14px] font-medium ${tab === k ? "bg-ink text-white" : "bg-fill"}`}>
                {F[k][0]} <span className="num opacity-70">{P.filter(F[k][1]).length}</span>
              </button>
            ))}
          </div>
          {sel && mk ? (
            <div className="mb-2 grid gap-2 rounded-[var(--radius-field)] bg-accent-soft px-3 py-2">
              <p className="text-[14px]">Pick 4 players. First 2 are team 1, last 2 are team 2.</p>
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-[10px] bg-surface px-3 py-2 text-[14px]">
                {[sel.slice(0, 2), sel.slice(2)].map((t, i) => <span key={i} className={`min-w-0 ${i ? "text-right" : ""}`}><small className="block text-[12px] text-muted">Team {i + 1}</small><b className="font-semibold [overflow-wrap:anywhere]">{[0, 1].map((j) => (t[j] ? pm[t[j]!]?.name : "—")).join(", ")}</b></span>).reduce((a, x, i) => (i ? [...a, <span key="vs" className="text-[12px] text-muted">vs</span>, x] : [x]), [] as React.ReactNode[])}
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="plain" disabled={sel.length < 3} onClick={() => setSel([sel[0]!, sel[2]!, sel[1]!, ...sel.slice(3)])}><Icon name="swap_horiz" />Swap teams</Button>
                <Button variant="plain" onClick={() => { setSel(null); setMk(false); }}>Cancel</Button>
                <Button disabled={sel.length < 4} onClick={() => { manualMatch(sel); setSel(null); setMk(false); }}>Add match</Button>
              </div>
            </div>
          ) : sel ? (
            <div className="mb-2 flex flex-wrap items-center gap-2 rounded-[var(--radius-field)] bg-accent-soft px-3 py-2">
              <p className="min-w-0 flex-1 text-[14px]">Pick who plays together. In balanced-teams mode a pair are always partners.</p>
              <Button variant="plain" onClick={() => setSel(null)}>Cancel</Button>
              <Button disabled={sel.length < 2} onClick={() => { group(sel); setSel(null); }}>Group {sel.length || ""}</Button>
            </div>
          ) : null}
          <ul className="divide-y divide-line">
            {blocks.map((mem) => {
              const p = mem[0]!;
              return p.pairId ? (
                <li key={p.pairId} className="py-2">
                  <section aria-label={`Group of ${p.gs}`} style={gcol(p)} className="rounded-[14px] border-2 border-[var(--gc)] bg-[color-mix(in_srgb,var(--gc)_6%,white)] px-2.5">
                    <header className="flex min-h-11 items-center gap-1.5 text-[14px] font-semibold text-[var(--gc)]"><Icon name="link" size={18} />Group of {p.gs}
                      {edit && !sel ? <button onClick={() => ungroup(p.key)} aria-label={`Ungroup ${mem.map((x) => x.name).join(", ")}`} className="ml-auto min-h-10 rounded-[var(--radius-field)] px-2.5 text-[13px] font-medium hover:bg-black/5">Ungroup</button> : null}</header>
                    <ul className="divide-y divide-line">{mem.map((x) => <li key={x.key}>{row(x)}</li>)}</ul>
                  </section>
                </li>
              ) : <li key={p.key}>{row(p)}</li>;
            })}
            {!shown.length ? <li className="py-6 text-center text-muted">{tab === "all" ? "No one checked in yet. Check players in on the Open Play tab." : "No players here."}</li> : null}
          </ul>
        </Card>
      </div>
      <section className="mt-6">
        <button onClick={() => setLog(!log)} aria-expanded={log} className="flex min-h-11 items-center gap-2 px-1 text-[15px] font-semibold">Activity <Icon name={log ? "expand_less" : "expand_more"} className="text-muted" /></button>
        {log ? (
          <ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-[var(--radius-card)] border border-border text-[14px]">
            {op.logs.filter((l) => l.sessionId === a.id).slice(0, 100).map((l) => (
              <li key={l.id} className="flex gap-3 px-4 py-2.5"><span className="num w-16 shrink-0 text-muted">{l.createdAt ? new Date(l.createdAt.toMillis()).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" }) : "now"}</span><span className="flex-1">{l.text}</span><span className="text-muted">{l.byName}</span></li>
            ))}
          </ul>
        ) : null}
      </section>

      {open ? <PlayerSheet p={pm[open.key] ?? open} playing={onCourt.has(open.key)} onClose={() => setOpen(null)} onLevel={() => { setLvl(pm[open.key] ?? open); setOpen(null); }} /> : null}
      {lvl ? <LevelPrefSheet p={lvl} onClose={() => setLvl(null)} /> : null}
      {pick ? "from" in pick ? (
        <CourtPicker title={`Move court ${pick.from} to…`} hint="Players and timer move with the game." onClose={() => setPick(null)}
          opts={cs.filter((c) => c.open && c.n !== pick.from && (onC(c.n) || !c.closing)).sort((x, y) => +!!onC(x.n) - +!!onC(y.n)).map((c) => { const o = onC(c.n); return { n: c.n, desc: o ? who(o) : "Free", verb: o ? "Swap" : "Move", go: () => moveCourt(pick.from, c.n) }; })} />
      ) : (
        <CourtPicker title="Assign to court" onClose={() => setPick(null)}
          opts={cs.filter((c) => c.open).map((c) => { const o = onC(c.n), ok = freeN.includes(c.n); return { n: c.n, desc: o ? who(o) : ok ? "Free" : "Closing", verb: ok ? "Call" : null, go: () => call(c.n, pick.m) }; })} />
      ) : null}
      {rep ? <ReplaceSheet m={rep.m} out={rep.p} onClose={() => setRep(null)} /> : null}
      {tvOpen && tv && tenant ? <TvSettingsSheet tenant={tenant} tv={tv} onClose={() => setTvOpen(false)} /> : null}
      {standOpen ? <StandingsSheet edit={edit} onClose={() => setStandOpen(false)} /> : null}
      {cfg ? <SettingsSheet s={S} onClose={() => setCfg(false)} /> : null}
      <WinnerSheet />
      {rc ? <RecallSheet act={act} players={P} onClose={() => setRc(false)} /> : null}
      {stopping ? <StopSheet left={act.length} done={idleN} onClose={() => setStopping(false)} /> : null}
    </div>
  );
}

function RecallSheet({ act, players, onClose }: { act: QMatch[]; players: QPlayer[]; onClose: () => void }) {
  const n = (k: RecallMode) => recallPlan(act, players, k);
  const [mode, setMode] = useState<RecallMode>(() => (n("next").cancel.length ? "next" : n("called").cancel.length ? "called" : "all"));
  const plan = n(mode), pl = (x: number, w: string) => `${x} ${w}${x === 1 ? "" : w.endsWith("ch") ? "es" : "s"}`;
  const ready = n("next").cancel.length, called = n("called").cancel.length - ready, away = n("all").back.length;
  const opts: [RecallMode, string, string, string?][] = [
    ["next", "Cancel next matches", !ready ? "No matches are lined up." : `The ${pl(ready, "match")} lined up ${ready === 1 ? "is" : "are"} removed. Their ${pl(n("next").players, "player")} go back to the queue and keep their wait time.`],
    ["called", "Cancel next and called matches", !called ? "No court is called and waiting to start." : `Also cancels ${pl(called, "court")} called but not started. ${called === 1 ? "That court becomes" : "Those courts become"} free. ${pl(n("called").players, "player")} go back to the queue.`],
    ["all", "Recall everyone to the queue", `Cancels next and called matches, and brings the ${pl(away, "player")} on Rest or Hold back to the queue. ${pl(n("all").players, "player")} in all.`, "Use this before making matches by hand."],
  ];
  const off = (k: RecallMode) => k === "next" ? !ready : k === "called" ? !called : !n("all").players;
  const verb = mode === "all" ? `Recall ${pl(plan.players, "player")}` : `Cancel ${pl(plan.cancel.length, "match")}`;
  return (
    <Sheet open onClose={onClose} title="Cancel or recall" footer={<><Button variant="plain" onClick={onClose}>Keep as is</Button><Button disabled={off(mode)} onClick={() => { recall(mode); onClose(); }}>{verb}</Button></>}>
      <p className="mb-3 text-muted">Pick what to undo. Games already playing keep going in every choice.</p>
      <div role="radiogroup" aria-label="What to undo" className="grid gap-2.5">
        {opts.map(([k, t, d, hint]) => (
          <button key={k} role="radio" aria-checked={mode === k} disabled={off(k)} onClick={() => setMode(k)}
            className={`flex items-start gap-3 rounded-[14px] border-[1.5px] p-3 text-left disabled:opacity-45 ${mode === k ? "border-accent bg-accent-soft/50" : "border-border"}`}>
            <span aria-hidden className={`mt-0.5 size-[22px] shrink-0 rounded-full ${mode === k ? "border-[7px] border-accent" : "border-2 border-[#c7cbd1]"}`} />
            <span><b className="block font-semibold">{t}</b><span className="block text-[14px] text-muted">{d}</span>{hint ? <span className="mt-1 block text-[13px] text-muted">{hint}</span> : null}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

function StopSheet({ left, done, onClose }: { left: number; done: number; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title="Stop matchmaking?" footer={<><Button variant="plain" onClick={onClose}>Keep matchmaking</Button><Button onClick={() => { stopMatchmaking(true); onClose(); }}>Stop matchmaking</Button></>}>
      <div className="grid gap-3">
        <p>No new matches will be made. {left ? `${left} match${left === 1 ? "" : "es"} already playing, called or lined up will finish.` : "No matches are left to finish."}</p>
        {done ? <p>{done} waiting player{done === 1 ? " has" : "s have"} no more games and {done === 1 ? "is" : "are"} done.</p> : null}
        <p className="text-muted">Nobody is checked out yet. You can resume any time.</p>
      </div>
    </Sheet>
  );
}

function CourtPicker({ title, hint, opts, onClose }: { title: string; hint?: string; opts: { n: number; desc: string; verb: string | null; go: () => void }[]; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title={title}>
      {hint ? <p className="mb-2 text-muted">{hint}</p> : null}
      <ul className="divide-y divide-line">
        {opts.map((o) => (
          <li key={o.n}>
            <button disabled={!o.verb} onClick={() => { o.go(); onClose(); }} className="flex min-h-12 w-full items-center gap-3 rounded-[var(--radius-field)] px-2 text-left hover:bg-fill disabled:opacity-50 disabled:hover:bg-transparent">
              <span className="w-20 shrink-0 font-semibold">Court {o.n}</span>
              <span className="num min-w-0 flex-1 truncate text-[14px] text-muted">{o.desc}</span>
              {o.verb ? <span className="text-[14px] font-semibold text-accent">{o.verb}</span> : null}
            </button>
          </li>
        ))}
        {!opts.length ? <li className="py-4 text-muted">No other court is open.</li> : null}
      </ul>
    </Sheet>
  );
}

function CourtCard({ n, closing, m, now, edit, onMove, hasReady, blocked, cap, children }: { n: number; closing: boolean; m?: QMatch; now: number; edit: boolean; onMove: () => void; hasReady: boolean; blocked: boolean; cap: number; children: React.ReactNode }) {
  const playing = m?.status === "playing", called = m?.status === "called", limit = playing && m.mode === "timed" ? (m.limit ?? cap) : null;
  const clk = gameClock(m?.startedAt ?? now, limit, now);
  const [again, setAgain] = useState(false);   // rests 5 s after a tap so taps don't pile up writes
  useEffect(() => { if (!again) return; const t = setTimeout(() => setAgain(false), 5000); return () => clearTimeout(t); }, [again]);
  const tone = called ? "text-warn" : !playing ? "text-muted" : clk.tone === "late" ? "text-danger" : clk.tone === "soon" ? "text-warn" : "text-accent";
  return (
    <div className={`flex min-w-0 flex-col rounded-[14px] border-[1.5px] p-3 ${called ? "border-warn/70 bg-[color-mix(in_srgb,var(--color-warn)_5%,white)]" : playing ? "border-accent/40 bg-accent-soft/40" : "border-border"}`}>
      <div className="mb-1 flex min-h-8 items-center gap-2">
        <span className="font-semibold">Court {n}</span>
        {edit && m ? <button aria-label={`Move or swap court ${n}`} title="Move or swap court" onClick={onMove} className="-my-1.5 grid h-11 w-9 place-items-center rounded-[10px] text-muted hover:bg-fill hover:text-ink"><Icon name="sync_alt" size={18} /></button> : null}
        {closing ? <span className="rounded-full bg-fill px-2 py-0.5 text-[12px] text-muted">Closing after this game</span> : null}
        <span className={`num ml-auto text-right font-semibold leading-tight ${playing ? "text-[17px]" : "text-[13px]"} ${tone}`}>{playing ? mmss(clk.ms) : called ? "Called" : "Free"}
          {limit ? <small className="block text-[12px] font-normal text-muted">{clk.over ? `${mmss(clk.over)} over` : `of ${limit} min`}</small> : null}</span>
      </div>
      {m ? <div className="flex-1">{children}</div> : <p className="m-auto py-5 text-muted">Free</p>}
      {edit ? (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {!m ? <Button variant="tinted" disabled={!hasReady || closing} onClick={() => call(n)}>Call next</Button> : null}
          {called ? <><Button className="!px-4" disabled={blocked} onClick={() => start(m)}>Start game</Button><Button variant="tinted" className="!px-3" disabled={again} onClick={() => { setAgain(true); callAgain(m); }}>{again ? "Called" : "Call again"}</Button><Button variant="plain" className="!px-3" onClick={() => uncall(m)}>Cancel call</Button></> : null}
          {playing ? <><Button className="!px-4" onClick={() => endGame(m, hasReady && !closing)}>{hasReady && !closing ? "End and call next" : "End game"}</Button>{hasReady && !closing ? <Button variant="plain" className="!px-3" onClick={() => endGame(m)}>End only</Button> : null}</> : null}
        </div>
      ) : null}
    </div>
  );
}
