import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { onSnapshot } from "firebase/firestore";
import { DEFAULT_TV, gameClock, GROUP_COLORS, LEVELS, tvCols, type Board, type DisplayCourt, type DisplayPlayer, type DisplayState } from "@pm/shared";
import { Icon } from "@pm/ui";
import { ref } from "@/data/live";
import { useTvSettings } from "@/data/tv";
import { CallPopup } from "./CallPopup";
import { Avatar } from "@/features/openplay/Avatar";
import { mmss, useNow } from "@/features/queue/useNow";
import "./display.css";

type Doc = (DisplayState & { at: number }) | { active: false; at: number; board?: Board };

/** TV queue display. Public: reads companies/{t}/public/display, which the queue device keeps current, and public/tv for its look. */
export function DisplayPage() {
  const { tenant } = useParams();
  const [d, setD] = useState<Doc | null | "err">(null);
  const tv = useTvSettings(tenant);
  const now = useNow(1000);
  const size = useSize();
  useEffect(() => (import.meta.env.MODE === "demo" ? demoFeed(setD)
    : tenant ? onSnapshot(ref(tenant, "public", "display"), (s) => setD((s.data() as Doc) ?? { active: false, at: 0 }), () => setD("err")) : undefined), [tenant]);
  useEffect(() => { document.title = "Queue display"; }, []);

  // a queue device still on the old version writes the old shape; wait for it to reload
  const view = d && d !== "err" && d.active && d.v === 2 ? d : null, look = tv ?? DEFAULT_TV;
  if (d === null || !tv) return <Center icon="tv" title="Loading the queue…" />;
  if (d === "err") return <Center icon="cloud_off" title="Can't load the queue" sub="Check this TV's internet connection. It reconnects on its own." />;
  if (!d.active && "board" in d && d.board) return <Leaderboard b={d.board} dark={look.theme === "dark"} />;
  if (!d.active) return <Center icon="sports_tennis" title="No Open Play right now" sub="The queue shows here once staff start a session." />;
  if (!view) return <Center icon="refresh" title="Queue device needs a reload" sub="Reload the app on the device running the queue." />;

  const n = view.courts.length, cols = tvCols(n, look.layout, size.w * (look.showNext ? 0.72 : 0.97), size.h * 0.78), c = view.counts, more = view.readyCount - view.next.length;
  const stats: [string, number, string?][] = [["Confirmed", c.confirmed], ["Checked in", c.checkedIn], ["Playing", c.playing, "ok"], ["Waiting", c.waiting, "wait"], ["Resting", c.resting], ["Left", c.left]];
  return (
    <div className={`tv ${look.theme === "dark" ? "dark" : ""}`}>
      <header className="tv-head">
        {look.logo ? <img src={look.logo} alt="" className="tv-logo" /> : <span className="tv-logo tv-mark"><Icon name="sports_tennis" size={32} /></span>}
        <h1>{view.label}</h1>
        <div className="tv-stats num">{stats.map(([l, v, k]) => <div key={l} className={k}><b>{v}</b><span>{l}</span></div>)}</div>
        <div className="tv-clock num">{new Date(now).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" })}{now - view.at > 60_000 ? <small>Reconnecting…</small> : null}</div>
      </header>
      <div className={`tv-main ${look.showNext ? "" : "solo"}`}>
        <div className={`tv-courts${cols === 1 && n > 1 ? ` one n${n}` : n === 2 && cols === 2 ? " big" : ""}`} style={look.layout === "cols" ? { gridAutoFlow: "column", gridTemplateRows: `repeat(${Math.ceil(n / cols)}, minmax(0, 1fr))`, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } : { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {view.courts.map((x) => <Court key={x.n} c={x} now={now} />)}
        </div>
        {look.showNext ? (
          <aside className="tv-next">
            <h2>{view.stopped ? "Last games" : "Up next"}{more > 0 ? <small>+{more} more</small> : null}</h2>
            {[0, 1, 2].map((i) => {
              const m = view.next[i];
              return m ? (
                <section key={i} className="tv-slot">
                  <header><span className="num">#{i + 1}</span>{look.showWait ? <span className="num"><b>{Math.max(0, Math.floor((now - m.waitFrom) / 60000))} min</b> avg wait</span> : null}</header>
                  <Teams m={m} />
                </section>
              ) : <section key={i} className="tv-slot">{i === 0 ? <p className="tv-free">{view.stopped ? "No more new games. Thank you for playing!" : "Next matches appear here."}</p> : null}</section>;
            })}
          </aside>
        ) : null}
      </div>
      <footer className="tv-legend num">
        {LEVELS.map(([l, , , bg, fg]) => <span key={l}><i className="tv-lv" style={{ background: bg, color: fg }}>{view.levels[l] ?? 0}</i>{l}</span>)}
        {view.levels.none ? <span><i className="tv-lv">{view.levels.none}</i>No level</span> : null}
      </footer>
      {view.board && now < (view.boardUntil ?? 0) ? <div className="tv-boardov"><Leaderboard b={view.board} dark={look.theme === "dark"} /></div> : null}
      {look.callPopup ? <CallPopup courts={view.courts} /> : null}
    </div>
  );
}

/** Demo: re-read the sample queue every 2 s, and re-call the called courts every 20 s so the call pop-up shows. */
function demoFeed(set: (d: Doc) => void) {
  let n = 0;
  const read = () => Promise.all([import("@/data/queueWrites"), import("@/data/openplay")]).then(([q, { useOP }]) => {
    if (++n % 10 === 0) useOP.setState((s) => ({ matches: s.matches.map((m) => (m.status === "called" ? { ...m, calledAt: Date.now() } : m)) }));
    set({ ...q.currentDisplay()!, at: Date.now() });
  });
  void read();
  const t = setInterval(read, 2000);
  return () => clearInterval(t);
}

function useSize() {
  const [s, set] = useState({ w: innerWidth, h: innerHeight });
  useEffect(() => { const f = () => set({ w: innerWidth, h: innerHeight }); addEventListener("resize", f); return () => removeEventListener("resize", f); }, []);
  return s;
}

function Court({ c, now }: { c: DisplayCourt; now: number }) {
  const playing = c.status === "playing", clk = gameClock(c.startedAt ?? now, playing && c.mode === "timed" ? c.limit : null, now);
  return (
    <section className={`tv-court ${c.status}`}>
      <header>
        <span>Court {c.n}{c.closing ? <small>Last game</small> : null}</span>
        {playing ? <span className={`tv-timer num ${clk.tone}`}>{mmss(clk.ms)}{playing && c.mode === "timed" && c.limit ? <small>{clk.over ? `${mmss(clk.over)} over` : `of ${c.limit} min`}</small> : null}</span>
          : <span className="tv-badge">{c.status === "called" ? "Called" : "Free"}</span>}
      </header>
      {c.status === "free" ? <p className="tv-free">Free</p> : <Teams m={c} />}
    </section>
  );
}

function Teams({ m }: { m: { t1: DisplayPlayer[]; t2: DisplayPlayer[]; noTeams: boolean } }) {
  return <div className="tv-teams"><div className="tv-team">{m.t1.map((p, i) => <Player key={i} p={p} />)}</div>{m.noTeams ? null : <div className="tv-vs">vs</div>}<div className="tv-team">{m.t2.map((p, i) => <Player key={i} p={p} />)}</div></div>;
}

export function Player({ p }: { p: DisplayPlayer }) {
  const L = LEVELS.find((x) => x[0] === p.l);
  return <div className="tv-player" data-group={p.g ?? undefined} style={p.g == null ? undefined : { ["--g" as string]: GROUP_COLORS[p.g] }}><Avatar name={p.n} src={p.a} /><b>{p.n}</b>{L ? <i className="tv-lv" style={{ background: L[3], color: L[4] }}>{L[1]}</i> : null}</div>;
}

function Leaderboard({ b, dark }: { b: Board; dark: boolean }) {
  const groups = [1, 2, 3].map((_, i) => b.rows.filter((r) => r.r === [...new Set(b.rows.map((x) => x.r))][i])), wl = (r: Board["rows"][number]) => <>{r.w} / {r.g} wins</>;
  return (
    <div className={`tv ${dark ? "dark" : ""}`}>
      <header className="tv-head"><span className="tv-logo tv-mark"><Icon name="trophy" size={32} /></span><h1>{b.label} · Top players</h1><div className="tv-clock num">{b.games} game{b.games === 1 ? "" : "s"}</div></header>
      <div className="tv-board">
        <div className="tv-pod">
          {[1, 0, 2].map((i) => {
            const g = groups[i]!;
            return (
              <div key={i} className={`p${i + 1}`}>
                {g.length ? <>{i === 0 ? <Icon name="crown" size={44} className="crown" /> : null}
                  <div className="who">{g.slice(0, 2).map((r) => <Avatar key={r.n} name={r.n} src={r.a} />)}</div>
                  <b>{g.slice(0, 2).map((r) => r.n).join(" and ")}{g.length > 2 ? ` +${g.length - 2}` : ""}</b><small className="num">{wl(g[0]!)}</small></> : null}
                <div className="step num">{g[0]?.r ?? i + 1}</div>
              </div>
            );
          })}
        </div>
        <div className="tv-list num">{b.rows.map((r) => <div key={r.n}><i>{r.r}</i><Avatar name={r.n} src={r.a} /><b>{r.n}</b><em>{r.w} <span>/ {r.g}</span></em></div>)}</div>
      </div>
    </div>
  );
}

function Center({ icon, title, sub }: { icon: string; title: string; sub?: string }) {
  return (
    <div className="grid h-dvh place-items-center bg-page p-8 text-center">
      <div><Icon name={icon} className="text-accent" size={64} /><h1 className="mt-3 text-[max(22px,2.6vw)] font-semibold">{title}</h1>{sub ? <p className="mt-2 text-[max(16px,1.5vw)] text-muted">{sub}</p> : null}</div>
    </div>
  );
}
