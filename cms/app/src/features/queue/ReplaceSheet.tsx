import type { QMatch, QPlayer, Replacement } from "@pm/shared";
import { Button, Sheet, toast } from "@pm/ui";
import { replacePlayer, replacements } from "@/data/queueWrites";
import { Avatar } from "@/features/openplay/Avatar";
import { LevelBadge } from "./LevelBadge";

const why = (r: Replacement) => [
  r.recent ? `Just played, ${r.wait} min ago` : `Waiting ${r.wait} min`,
  `${r.games} game${r.games === 1 ? "" : "s"}`,
  r.levelGap == null ? "" : r.levelGap === 0 ? "Teams balanced" : `Teams ${r.levelGap} level${r.levelGap === 1 ? "" : "s"} apart`,
  r.partner ? (r.partner.times ? `Partnered with ${r.partner.name} ${r.partner.times}×` : `New partner for ${r.partner.name}`) : "",
].filter(Boolean).join(" · ");

/** Pick who takes a player's place in a match that hasn't started (V1 qReplace). */
export function ReplaceSheet({ m, out, onClose }: { m: QMatch; out: QPlayer; onClose: () => void }) {
  const L = replacements(m, out.key);
  return (
    <Sheet open onClose={onClose} title={`Replace ${out.name}`}>
      {L.length ? (
        <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
          {L.map((r, i) => (
            <li key={r.p.key} className="flex items-center gap-3 px-3.5 py-2.5">
              <Avatar name={r.p.name} src={r.p.avatar} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><b className="font-medium">{r.p.name}</b><LevelBadge level={r.p.level} />
                  {r.tier === 2 ? <span className="rounded-full bg-[color-mix(in_srgb,var(--color-warn)_12%,white)] px-2 py-0.5 text-[12px] font-semibold text-warn">Wider levels</span>
                    : i === 0 && !r.recent ? <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[12px] font-semibold text-accent">Best pick</span> : null}</div>
                <div className="text-[13px] text-muted">{why(r)}</div>
              </div>
              <Button variant="tinted" className="shrink-0 !px-4" aria-label={`Choose ${r.p.name}`} onClick={() => { if (replacePlayer(m.id, out.key, r.p.key)) toast(`${out.name} replaced with ${r.p.name}`, "ok"); onClose(); }}>Choose</Button>
            </li>
          ))}
        </ul>
      ) : <p className="text-muted">No one is available to replace them right now.</p>}
      <p className="mt-3 text-[13px] text-muted">Not listed: players resting, on hold, in a match, in a group, or without a level.</p>
    </Sheet>
  );
}
