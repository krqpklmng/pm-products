import { useState } from "react";
import { standings } from "@pm/shared";
import { Button, Icon, Sheet } from "@pm/ui";
import { useOP } from "@/data/openplay";
import { players, showStandingsOnTv } from "@/data/queueWrites";
import { Avatar } from "@/features/openplay/Avatar";
import { LevelBadge } from "./LevelBadge";

const MEDAL = ["bg-[#fcd977] text-[#7a4b00]", "bg-[#dfe3e8] text-[#4b5563]", "bg-[#f8c9b0] text-[#8a3a12]"];

/** This session's standings so far, from the games with a result. Read-only; "Show on TV" puts the top 10 on the TV for 20 s. */
export function StandingsSheet({ edit, onClose }: { edit: boolean; onClose: () => void }) {
  const op = useOP();
  const [sent, setSent] = useState(false);
  const a = op.active, s = standings(op.matches.filter((m) => m.sessionId === a?.id), players());
  const show = () => { showStandingsOnTv(); setSent(true); setTimeout(() => setSent(false), 20_000); };
  return (
    <Sheet open onClose={onClose} title="Standings"
      footer={edit && s.rows.length ? <Button className="w-full" variant="tinted" disabled={sent} onClick={show}><Icon name="tv" size={20} />{sent ? "On the TV for 20 seconds" : "Show on TV"}</Button> : undefined}>
      <p className="-mt-2 mb-3 text-[14px] text-muted">{a?.label ?? "Open Play"} · so far</p>
      {!s.rows.length ? (
        <p className="py-8 text-center text-muted"><Icon name="leaderboard" size={40} className="mb-2 block text-accent" />No results yet. Standings show after the first game ends with a winner.</p>
      ) : (
        <>
          <ol className="num -mx-1">
            {s.rows.map((r) => (
              <li key={r.key} className={`flex min-h-14 items-center gap-3 border-b border-line px-1 py-2 ${r.left ? "text-muted" : ""}`}>
                <span className={`grid size-8 shrink-0 place-items-center rounded-full text-[14px] font-bold ${MEDAL[r.r - 1] ?? "text-muted"}`} aria-label={`Rank ${r.r}`}>{r.r}</span>
                <Avatar name={r.name} src={r.avatar} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5"><b className="font-semibold [overflow-wrap:anywhere]">{r.name}</b><LevelBadge level={r.level} />{r.left ? <span className="rounded-full bg-fill px-2 text-[12px] font-semibold">Left</span> : null}</span>
                  <span className="block text-[13px] text-muted">{r.g} game{r.g === 1 ? "" : "s"} · {r.pct}%</span>
                </span>
                <span className="shrink-0 text-right text-[17px] font-bold" aria-label={`${r.w} wins, ${r.l} losses`}><span className="text-accent">{r.w}</span>–{r.l}</span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-[13px] text-muted">Based on {s.games} game{s.games === 1 ? "" : "s"} with a result.{s.noResult ? ` ${s.noResult} ended without one.` : ""} Most wins first; with the same wins, fewer games ranks higher.</p>
        </>
      )}
    </Sheet>
  );
}
