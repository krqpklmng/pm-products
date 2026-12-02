import { useState } from "react";
import { create } from "zustand";
import type { QMatch } from "@pm/shared";
import { Button, Icon, Sheet } from "@pm/ui";
import { useOP } from "@/data/openplay";
import { end, guard, players } from "@/data/queueWrites";
import { Avatar } from "@/features/openplay/Avatar";

const useAsk = create<{ m: QMatch | null; thenCall: boolean }>(() => ({ m: null, thenCall: false }));
/** End game: asks who won first when Record results is on. */
export function endGame(m: QMatch, thenCall = false) {
  if (!useOP.getState().cfg.recordResults) return end(m, thenCall);
  if (guard()) useAsk.setState({ m, thenCall });
}

/** Tap the winning team, or with "Just the next 4" the two winners. */
export function WinnerSheet() {
  const { m, thenCall } = useAsk(), [pick, setPick] = useState<string[]>([]);
  if (!m) return null;
  const P = players(), name = (k: string) => P.find((p) => p.key === k)?.name ?? "?", av = (k: string) => P.find((p) => p.key === k)?.avatar ?? null;
  const close = () => { useAsk.setState({ m: null }); setPick([]); };
  const done = (won: string[] | null) => { end(m, thenCall, won); close(); };
  const toggle = (k: string) => setPick(pick.includes(k) ? pick.filter((x) => x !== k) : pick.length < 2 ? [...pick, k] : pick);
  const ok = !m.noTeams || pick.length === 2;
  const box = (on: boolean) => `flex min-h-12 w-full items-center gap-2.5 rounded-[12px] border-[1.5px] p-3 text-left ${on ? "border-accent bg-accent-soft" : "border-border"}`;
  const Row = ({ k }: { k: string }) => <span className="flex min-w-0 items-center gap-2"><Avatar name={name(k)} src={av(k)} size={28} /><span className="truncate font-semibold">{name(k)}</span></span>;
  const team = (keys: string[], n: number) => (
    <button key={n} role="radio" aria-label={`Team ${n}`} aria-checked={pick[0] === keys[0]} onClick={() => setPick(keys)} className={`${box(pick[0] === keys[0])} flex-col !items-start`}>
      <span className="flex items-center gap-1 text-[13px] text-muted">{pick[0] === keys[0] ? <Icon name="trophy" size={16} className="text-accent" /> : null}Team {n}</span>
      {keys.map((k) => <Row key={k} k={k} />)}
    </button>
  );
  return (
    <Sheet open onClose={close} title="Who won?"
      footer={<><Button variant="plain" onClick={() => done(null)}>Skip</Button><Button disabled={!ok || !pick.length} onClick={() => done(pick)}>{thenCall ? "End and call next" : "End game"}</Button></>}>
      <p className="mb-3 text-muted">Court {m.court}.{m.noTeams ? " Tap the two winners." : ""} Skip leaves this game out of the leaderboard.</p>
      {m.noTeams ? (
        <div className="grid gap-2" role="group" aria-label="Winners">
          {[...m.team1, ...m.team2].map((k) => <button key={k} aria-pressed={pick.includes(k)} onClick={() => toggle(k)} className={box(pick.includes(k))}><Row k={k} />{pick.includes(k) ? <Icon name="trophy" size={18} className="ml-auto text-accent" /> : null}</button>)}
        </div>
      ) : <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Winning team">{team(m.team1, 1)}{team(m.team2, 2)}</div>}
    </Sheet>
  );
}
