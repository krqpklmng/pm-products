import { suggestTrends, type OpTrends, type Regular } from "@pm/shared";
import { Bars, dayOf, Empty, min, More, Note, Pairs, pct, plural, Section, Suggestions, Tiles } from "./parts";

const short = (t: number) => new Date(t).toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" });
const list = "divide-y divide-line text-[14px]";
function People({ people, empty, last }: { people: Regular[]; empty: string; last?: boolean }) {
  if (!people.length) return <Empty>{empty}</Empty>;
  return <><ul className={list}>{people.slice(0, 12).map((x) => <li key={x.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2"><span className="min-w-0 font-medium [overflow-wrap:anywhere]">{x.name}</span><span className="num text-muted">{last ? `last ${dayOf(x.last)}` : `${plural(x.sessions, "session")}, ${plural(x.games, "game")}, wait ${min(x.avgWaitMs)}`}</span></li>)}</ul>{people.length > 12 ? <Note>And {people.length - 12} more.</Note> : null}</>;
}

export function TrendsReport({ t, to, open }: { t: OpTrends; to: number; open: (id: string) => void }) {
  const S = t.sessions, rows = (f: (r: (typeof S)[number]) => number | null) => S.map((r) => ({ at: r.start, v: f(r) }));
  return (
    <div className="grid gap-4">
      <Suggestions list={S.some((r) => r.checkedIn >= 8 && r.games.length >= 8) ? suggestTrends(t, to) : null} none="Nothing keeps coming back in these sessions." />
      <Tiles items={[["Sessions", S.length], ["Different players", t.people], ["Games", t.games, `${t.avgGames.toFixed(1)} per player visit`], ["Typical wait", min(t.medianWaitMs)], ["Fairness", pct(t.avgFairness), "average"], ["Even games", pct(t.evenShare), "by level"]]} />
      <Section title="Session by session" sub="Oldest to newest.">
        <div className="grid gap-5 md:grid-cols-2">
          <Bars label="Players" rows={rows((r) => r.checkedIn)} fmt={(v) => plural(v, "player")} at={short} />
          <Bars label="Typical wait" rows={rows((r) => r.medianWaitMs)} fmt={(v) => min(v)} at={short} />
          <Bars label="Average games" rows={rows((r) => r.avgGames)} fmt={(v) => v.toFixed(1)} at={short} />
          <Bars label="Fairness" rows={rows((r) => r.fairness)} fmt={(v) => pct(v)} at={short} max={1} />
          <Bars label="Even games" rows={rows((r) => r.evenShare)} fmt={(v) => pct(v)} at={short} max={1} />
        </div>
        <More label="Show sessions">
          <ul className="divide-y divide-line">{[...S].reverse().map((r) => <li key={r.id}><button onClick={() => open(r.id)} className="flex min-h-12 w-full flex-wrap items-baseline gap-x-3 py-2 text-left hover:bg-fill"><span className="min-w-0 flex-1 basis-48 font-medium text-accent">{dayOf(r.start)}, {r.label}</span><span className="num text-[14px] text-muted">{plural(r.checkedIn, "player")}, {plural(r.games.length, "game")}, {r.avgGames.toFixed(1)} each, wait {min(r.medianWaitMs)}, fairness {pct(r.fairness)}, even {pct(r.evenShare)}</span></button></li>)}</ul>
        </More>
        {S.some((r) => r.est.rest || r.est.levels) ? <Note>Some older sessions have no rest or level record, so their waits and even games are estimates.</Note> : null}
      </Section>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Section title="Regulars" sub="3 or more sessions in the last 30 days."><People people={t.regulars} empty="No regulars yet." /></Section>
        <Section title="Plays together most" sub="3 or more games over 2 or more sessions."><Pairs list={t.pairs} trends /></Section>
        <Section title="New players" sub={`First seen in the last 14 days, out of ${t.days} days checked.`}><People people={t.fresh} empty="No new players." /></Section>
        <Section title="Stopped coming" sub="Regulars earlier in the period, none in the last 14 days.">{t.slipping ? <People people={t.slipping} empty="No regulars have stopped coming." last /> : <Empty>Pick 60 days or more to see who stopped coming.</Empty>}</Section>
        <Section title="Left after a long wait" sub="Left 30 minutes or more before the end, after waiting past the target.">
          {t.leftAfterWait.length ? <><ul className={list}>{t.leftAfterWait.slice(0, 12).map((x) => <li key={x.id + x.at} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2"><span className="font-medium">{x.name}</span><span className="num text-muted">{dayOf(x.at)}, waited {min(x.waitMs)}, {x.returned ? "came back" : "not back yet"}</span></li>)}</ul>{t.leftAfterWait.length > 12 ? <Note>And {t.leftAfterWait.length - 12} more.</Note> : null}</> : <Empty>No one left after a long wait.</Empty>}
        </Section>
      </div>
    </div>
  );
}
