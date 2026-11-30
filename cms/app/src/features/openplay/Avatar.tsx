import { useState } from "react";

const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0] ?? "").join("").toUpperCase();
/** Player photo from Reclub, falling back to initials. */
export function Avatar({ name, src, size = 40 }: { name: string; src?: string | null; size?: number }) {
  const [bad, setBad] = useState(false);
  return (
    <span className="relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-fill font-semibold text-muted" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden>
      {initials(name)}
      {src && !bad ? <img src={src} alt="" referrerPolicy="no-referrer" loading="lazy" onError={() => setBad(true)} className="absolute inset-0 size-full object-cover" /> : null}
    </span>
  );
}
