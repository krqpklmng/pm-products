import { courtMap, iso, type CourtView } from "@pm/shared";

type P3 = [number, number, number?];
const pts = (a: P3[]) => a.map(([x, y, z]) => iso(x, y, z).map((v) => v.toFixed(1)).join()).join(" ");
const quad = (x: number, y: number, w: number, d: number, z: number): P3[] => [[x, y, z], [x + w, y, z], [x + w, y + d, z], [x, y + d, z]];
const DARK = "#020b24";

/** The venue's courts, drawn to scale (7 ft kitchens). With `onPick`, free courts are buttons. */
export function CourtMap({ n, states, onPick }: { n: number; states: CourtView[]; onPick?: (court: number) => void }) {
  const { W, D, X, Y, courts, viewBox } = courtMap(n), z = 7;
  return (
    <svg viewBox={viewBox} role="group" aria-label="Court map">
      <polygon points={pts([[0, Y, 0], [X, Y, 0], [X, Y, -16], [0, Y, -16]])} fill="var(--bk-deep)" />
      <polygon points={pts([[X, 0, 0], [X, Y, 0], [X, Y, -16], [X, 0, -16]])} fill="var(--bk-deep)" opacity=".75" />
      <polygon points={pts(quad(0, 0, X, Y, 0))} fill="#fff" opacity=".16" />
      {courts.map(({ court, x, y }) => {
        const s = states[court - 1] ?? { court, state: "taken", label: "" };
        const can = onPick && (s.state === "free" || s.state === "yours"), [tx, ty] = iso(x, y, z);
        const line = (a: number) => <polyline className="ln" points={pts([[x + a, y + 4, z], [x + a, y + D - 4, z]])} />;
        return (
          <g key={court} className={`bk-ct ${s.state}`} aria-label={`Court ${court}${s.label ? `, ${s.label}` : ""}`}
            {...(can ? { role: "button", tabIndex: 0, "aria-pressed": s.state === "yours", onClick: () => onPick(court), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(court); } } } : { role: "img" })}>
            <polygon points={pts(quad(x, y, W, D, 0))} fill={DARK} opacity=".3" />
            <g className="slab">
              <polygon points={pts([[x, y + D, z], [x + W, y + D, z], [x + W, y + D, 0], [x, y + D, 0]])} fill={DARK} opacity=".85" />
              <polygon points={pts([[x + W, y, z], [x + W, y + D, z], [x + W, y + D, 0], [x + W, y, 0]])} fill={DARK} opacity=".7" />
              <polygon points={pts(quad(x, y, W, D, z))} className="floor" />
              <polygon points={pts(quad(x + 75, y, 70, D, z))} className="kit" />
              <polygon points={pts(quad(x + 4, y + 4, W - 8, D - 8, z))} className="ln" />
              {line(75)}{line(145)}
              <polygon points={pts([[x + 110, y, z], [x + 110, y + D, z], [x + 110, y + D, z + 15], [x + 110, y, z + 15]])} fill="#fff" opacity=".55" />
              <polyline points={pts([[x + 110, y, z + 15], [x + 110, y + D, z + 15]])} stroke="#fff" strokeWidth="3" />
              <g transform={`matrix(.866 .5 -.866 .5 ${tx} ${ty})`} style={{ fontFamily: "var(--bk-display)", fontWeight: 600 }} textAnchor="middle">
                <text x="40" y="68" fontSize={court > 9 ? 44 : 52}>{court}</text>
                <text x="182" y="57" fontSize="20">{s.label}</text>
              </g>
              <polygon points={pts(quad(x - 4, y - 4, W + 8, D + 8, z))} className="ring" />
            </g>
          </g>
        );
      })}
    </svg>
  );
}
