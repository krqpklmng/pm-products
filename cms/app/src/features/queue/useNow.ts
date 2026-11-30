import { useEffect, useState } from "react";
/** Re-renders every `ms` so wait times and game timers stay current. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(i); }, [ms]);
  return now;
}
export const mmss = (ms: number) => { const s = Math.max(0, Math.floor(Math.abs(ms) / 1000)); return `${ms < 0 ? "-" : ""}${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
