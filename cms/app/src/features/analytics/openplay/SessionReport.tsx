import { suggest, type OpReport } from "@pm/shared";
import { Banner } from "@pm/ui";
import { clock, dayOf, Empty, Est, GradeBar, LevelTag, min, More, Note, Pairs, pct, plural, Section, Suggestions, Tiles, TimeCharts } from "./parts";
import { PlayerTable } from "./PlayerTable";

const row = "flex items-baseline justify-between gap-4 py-2";
const list = "divide-y divide-line text-[14px]";
const h3 = "mb-1 mt-4 text-[13px] font-semibold text-muted";

export function SessionReport({ r }: { r: OpReport }) {
  const some = r.est.rest || r.est.levels || r.est.courts || r.est.out, elig = r.players.filter((p) => p.eligible && p.expected != null);
  const few = elig.filter((p) => p.expected! - p.games > 1).length, met = [...r.players].filter((p) => p.games).sort((a, b) => b.met - a.met);
  const grpFar = r.games.filter((g) => g.grp && g.grade === "far").length;
  const facts: [string, React.ReactNode][] = [
    ["First in", r.first ? `${r.first.name}, ${clock(r.first.in)}` : "–"],
    ["Last out", !r.last ? "–" : r.stayed ? `${plural(r.stayed, "player")} stayed to the end` : <>{r.last.name}, {clock(r.last.out)}{r.last.outKind === "est" ? <Est /> : null}</>],
    ["Courts in use", <>{pct(r.courtUse)} of open time{r.est.courts ? <Est /> : null}</>],
    ["Between games", r.turnoverN ? `${min(r.turnoverMs)} typical, while 4 or more waited` : "No gaps while players waited"],
  ];
  if (r.unusual) facts.push(["Unusual games", `${plural(r.unusual, "game")} under 2 or over 60 min, left out of averages`]);
  return (
    <div className="grid gap-4">
      <div><h1 className="text-[20px] font-semibold">{r.label}</h1><p className="text-[14px] text-muted">{dayOf(r.start)}, {clock(r.start)} to {r.live ? "now" : clock(r.end)}{r.stoppedAt ? `, matchmaking stopped ${clock(r.stoppedAt)}` : ""}</p></div>
      {r.live ? <Banner icon="sensors">Live, so far. Numbers change until the session ends. Use Refresh for the latest.</Banner> : r.neverEnded ? <Banner kind="warn" icon="info">This session was never ended, so it stops at its last record.</Banner> : null}
      {some ? <Banner icon="info">Parts of this session weren't recorded. Numbers marked est. are estimates.</Banner> : null}
      <Suggestions list={suggest(r)} none="Nothing stands out. Waits, levels and courts look fine." />
      <Tiles items={[
        ["Players", r.checkedIn, r.first ? `First in ${r.first.name}, ${clock(r.first.in)}` : undefined], ["Games", r.games.length, r.medianGameMs ? `Typically ${min(r.medianGameMs)}` : undefined], ["Average games", r.avgGames.toFixed(1), "per player"],
        ["Typical wait", <>{min(r.medianWaitMs)}{r.est.rest ? <Est /> : null}</>, `Average ${min(r.avgWaitMs)}`], ["Longest wait", r.longest ? min(r.longest.longestMs) : "–", r.longest?.name], ["Even games", <>{pct(r.evenShare)}{r.est.levels ? <Est /> : null}</>, "by level"],
      ]} />
      <Section title="Fair play" sub={r.fairness == null ? "The fairness score needs 8 players with a level who stayed 30 minutes." : <><b className="num text-ink">{pct(r.fairness)}</b> got the games their time here should give, within 1 game{few ? `. ${plural(few, "player")} got fewer` : ""}.</>}>
        <PlayerTable r={r} />
        <Note>Expected games come from how long each player was here, rest removed. Wait runs from check-in, the last game, or return to the queue until the next game starts. Rest isn't counted, hold is. Time after the last game is left out.</Note>
      </Section>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Section title="Level match" sub="Graded by player levels. Scores aren't recorded, so results don't count.">
          <GradeBar g={r.grades} />
          <h3 className={h3}>Wait by level</h3>
          <ul className={list}>{r.levels.map((l) => <li key={l.lv} className={row}><span className="flex flex-wrap items-center gap-x-2"><LevelTag level={l.level} />{l.level} <span className="num text-muted">{plural(l.players, "player")}</span></span><span className="num shrink-0">{min(l.avgWaitMs)} average</span></li>)}</ul>
          {r.farPlayers.length ? <><h3 className={h3}>Most often in far apart games</h3><ul className={list}>{r.farPlayers.map((p) => <li key={p.name} className={row}><span>{p.name}</span><span className="num text-muted">{p.far} of {plural(p.games, "game")}</span></li>)}</ul></> : null}
          {r.noLevel.length ? <p className="mt-3 text-[14px]"><b className="font-semibold">No level:</b> {r.noLevel.join(", ")}</p> : null}
          {grpFar ? <Note>{plural(grpFar, "far apart game")} had players grouped by staff, who chose to play together.</Note> : null}
          <More label="Levels by hour"><ul className={list}>{r.levelMix.map((x) => <li key={x.at} className="flex gap-3 py-2"><span className="num w-20 shrink-0 text-muted">{clock(x.at)}</span><span>{Object.entries(x.counts).map(([l, c]) => `${c} ${l}`).join(", ")}</span></li>)}</ul></More>
          <Note>Even: levels and teams within 1. Close: within 2. Far apart: more than that.</Note>
        </Section>
        <Section title="Courts and hours">
          <dl className={`mb-4 ${list}`}>{facts.map(([k, v]) => <div key={k} className={row}><dt className="shrink-0 text-muted">{k}</dt><dd className="num text-right">{v}</dd></div>)}</dl>
          <TimeCharts B={r.buckets} est={r.est.courts} />
        </Section>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Section title="Plays together most" sub={r.repeatRate == null ? undefined : `${pct(r.repeatRate)} of pairings were repeats.`}><Pairs list={r.pairs.filter((p) => p.together >= 2)} /></Section>
        <Section title="Different people met" sub="Most and fewest, among players with games.">
          {met.length ? <ul className={list}>{(met.length > 6 ? [...met.slice(0, 3), ...met.slice(-3)] : met).map((p) => <li key={p.key} className={row}><span>{p.name}</span><span className="num text-muted">{p.met} in {plural(p.games, "game")}</span></li>)}</ul> : <Empty>No finished games.</Empty>}
        </Section>
      </div>
    </div>
  );
}
