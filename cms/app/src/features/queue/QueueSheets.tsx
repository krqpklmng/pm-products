import { useState } from "react";
import { LEVELS, LEVEL_HELP, PLAY_PREFS, type QPlayer, type QSettings } from "@pm/shared";
import { Button, Field, Segmented, Sheet } from "@pm/ui";
import { saveQueueSettings, setLevel, setStatus, ungroup, type QAction } from "@/data/queueWrites";
import { saveRecordResults, useOP } from "@/data/openplay";
import { Avatar } from "@/features/openplay/Avatar";

const STATUS: Record<string, string> = { available: "Waiting", rest: "Resting", hold: "On hold", left: "Left" };
export const statusLabel = (p: QPlayer) => STATUS[p.status] ?? p.status;

export function PlayerSheet({ p, playing, onClose, onLevel }: { p: QPlayer; playing: boolean; onClose: () => void; onLevel: () => void }) {
  const act = (s: QAction) => { setStatus(p.key, s); onClose(); };
  const btns: [QAction, string, string][] = p.status === "left" ? [["back", "Back in the queue", "primary"]]
    : p.status === "rest" ? [["back", "Back from rest", "primary"], ["left", "Mark as left", "plain"]]
    : p.status === "hold" ? [["back", "Release hold", "primary"], ["rest", "Rest", "tinted"], ["left", "Mark as left", "plain"]]
    : [[p.lastGame ? "notlast" : "last", p.lastGame ? "Cancel last game" : "Mark as last game", "tinted"], ["rest", "Rest (wait time pauses)", "tinted"], ["hold", "Hold for a few minutes", "tinted"], ["left", "Mark as left", "plain"]];
  return (
    <Sheet open onClose={onClose} title={p.name}
      footer={<div className="grid gap-2">{btns.map(([k, l, v]) => <Button key={k} variant={v as "primary"} disabled={playing && !["left", "last", "notlast"].includes(k)} className={`w-full ${k === "left" ? "!text-danger" : ""}`} onClick={() => act(k)}>{l}</Button>)}</div>}>
      <div className="flex items-center gap-3">
        <Avatar name={p.name} src={p.avatar} size={52} />
        <div className="text-[15px]"><div>{p.level ?? <span className="text-warn">No level yet</span>}</div><div className="text-muted">{statusLabel(p)}, {p.games} game{p.games === 1 ? "" : "s"}{p.pairId ? ", in a group" : ""}{p.lastGame && p.status === "available" ? ", last game" : ""}</div></div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {p.cid ? <Button variant="tinted" onClick={onLevel}>{p.level ? "Change level" : "Add level"}</Button> : null}
        {p.pairId ? <Button variant="plain" onClick={() => { ungroup(p.key); onClose(); }}>Ungroup</Button> : null}
      </div>
      {playing ? <p className="mt-3 text-[14px] text-muted">This player is on a court now.{p.lastGame ? " They leave after this game." : ""}</p> : null}
    </Sheet>
  );
}

export function LevelPrefSheet({ p, onClose }: { p: QPlayer; onClose: () => void }) {
  const [lv, setLv] = useState(p.level ?? "");
  const [pf, setPf] = useState(p.pref);
  return (
    <Sheet open onClose={onClose} title={`${p.level ? "Change" : "Add"} level, ${p.name}`}
      footer={<Button className="w-full" disabled={!lv} onClick={() => { setLevel(p.cid!, p.name, p.level ?? null, lv, pf); onClose(); }}>Save level</Button>}>
      <div role="radiogroup" aria-label="Level" className="grid gap-2">
        {LEVELS.map(([l, short, , bg, fg]) => (
          <button key={l} role="radio" aria-checked={lv === l} onClick={() => setLv(l)} className={`flex min-h-12 items-center gap-3 rounded-[var(--radius-field)] border px-3 text-left ${lv === l ? "border-accent bg-accent-soft" : "border-border"}`}>
            <span className="inline-grid size-8 shrink-0 place-items-center rounded-full border border-line text-[13px] font-bold" style={{ background: bg, color: fg }}>{short}</span>
            <span><b className="block font-semibold">{l}</b><span className="block text-[13px] text-muted">{LEVEL_HELP[l]}</span></span>
          </button>
        ))}
      </div>
      <div className="mb-2 mt-4 text-[13px] font-semibold text-muted">Plays with</div>
      <Segmented label="Plays with" value={pf} onChange={setPf} options={PLAY_PREFS.map(([k, n]) => [k, n])} />
    </Sheet>
  );
}

export function SettingsSheet({ s, onClose }: { s: QSettings; onClose: () => void }) {
  const [tm, setTm] = useState(s.TEAM_MODE);
  const [auto, setAuto] = useState(s.AUTO_CALL !== false);
  const [md, setMd] = useState(s.GAME_MODE);
  const [rec, setRec] = useState(!!useOP.getState().cfg.recordResults);
  const [v, setV] = useState({ cap: String(s.CAP_MIN), depth: s.READY_DEPTH == null ? "" : String(s.READY_DEPTH), r1: String(s.RELAX_1), r2: String(s.RELAX_2), hold: String(s.HOLD_MAX_MIN) });
  const n = (x: string, d: number) => Math.max(1, parseInt(x, 10) || d);
  const put = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  const Help = ({ children }: { children: React.ReactNode }) => <p className="mt-1.5 text-[13px] text-muted">{children}</p>;
  return (
    <Sheet open onClose={onClose} title="Queue settings"
      footer={<Button className="w-full" onClick={() => { saveRecordResults(rec); saveQueueSettings({ AUTO_CALL: auto, TEAM_MODE: tm, GAME_MODE: md, CAP_MIN: md === "timed" ? n(v.cap, 15) : s.CAP_MIN, READY_DEPTH: v.depth.trim() ? n(v.depth, 2) : null, RELAX_1: n(v.r1, 15), RELAX_2: n(v.r2, 25), HOLD_MAX_MIN: n(v.hold, 5) }); onClose(); }}>Save queue settings</Button>}>
      <div className="grid gap-5">
        <div><div className="mb-2 text-[13px] font-semibold text-muted">Team assignment</div>
          <Segmented label="Team assignment" value={tm} onChange={setTm} options={[["teams", "Recommend teams"], ["next4", "Just the next 4"]]} />
          <Help>Recommend teams sets balanced 2 vs 2 teams, and groups always play as partners. Just the next 4 only picks the players; they choose partners.</Help></div>
        <div><div className="mb-2 text-[13px] font-semibold text-muted">Call to a free court</div>
          <Segmented label="Call to a free court" value={auto ? "on" : "off"} onChange={(x) => setAuto(x === "on")} options={[["on", "Automatic"], ["off", "Staff calls"]]} />
          <Help>Automatic calls the next match a few seconds after a court is free. Staff still press Start game. A cancelled call waits for staff.</Help></div>
        <div><div className="mb-2 text-[13px] font-semibold text-muted">Record results</div>
          <Segmented label="Record results" value={rec ? "on" : "off"} onChange={(x) => setRec(x === "on")} options={[["off", "Off"], ["on", "On"]]} />
          <Help>On asks who won at End game, and the TV shows a leaderboard when the session ends. Kept for every session.</Help></div>
        <div><div className="mb-2 text-[13px] font-semibold text-muted">Game timing</div>
          <Segmented label="Game timing" value={md} onChange={setMd} options={[["timed", "Timed"], ["open", "Open"]]} />
          <Help>Timed shows a countdown on each court. Open has no time limit.</Help></div>
        {md === "timed" ? <div><Field label="Game length (minutes)" inputMode="numeric" value={v.cap} onChange={put("cap")} /><Help>The timer turns amber 3 minutes before and red at this time. You still press End.</Help></div> : null}
        <div><Field label="Matches lined up" inputMode="numeric" placeholder="Auto" value={v.depth} onChange={put("depth")} /><Help>How many next matches are prepared while courts are busy. Blank means automatic.</Help></div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Loosen levels after (min)" inputMode="numeric" value={v.r1} onChange={put("r1")} />
          <Field label="Loosen again after (min)" inputMode="numeric" value={v.r2} onChange={put("r2")} />
        </div>
        <Help>Long waits widen the level range by one step each time, and an idle court may widen it sooner. Same level only never widens, except within a group. Beginner and Advanced are never matched together.</Help>
        <div><Field label="Hold length (minutes)" inputMode="numeric" value={v.hold} onChange={put("hold")} /><Help>A player on hold is skipped, then rejoins automatically.</Help></div>
      </div>
    </Sheet>
  );
}
