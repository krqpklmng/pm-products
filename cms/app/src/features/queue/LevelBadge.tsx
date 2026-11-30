import { LEVELS } from "@pm/shared";

/** Short level pill (N, LI, HI…) used in match lineups. */
export function LevelBadge({ level }: { level?: string | null }) {
  const L = LEVELS.find((x) => x[0] === level);
  return L ? <span title={L[0]} className="inline-grid h-[21px] min-w-[27px] shrink-0 place-items-center rounded-full border border-black/15 px-1.5 text-[11px] font-bold leading-none" style={{ background: L[3], color: L[4] }}>{L[1]}</span> : null;
}
