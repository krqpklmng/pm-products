import { useEffect } from "react";
import { useOP } from "@/data/openplay";
import { useLive } from "@/data/live";
import { heartbeat, isLeader, publishDisplay, tick } from "@/data/queueWrites";

/** Keeps the queue moving on the leader device, on every tab (V1 ran qTick on every data change). */
export function QueueRunner() {
  useEffect(() => {
    let t = 0;
    const sched = () => { clearTimeout(t); t = window.setTimeout(() => { if (isLeader()) { tick(); publishDisplay(); } }, 250); };
    const a = useOP.subscribe(sched), b = useLive.subscribe((s, p) => { if (s.customers !== p.customers) sched(); });
    const iv = window.setInterval(sched, 5_000), hb = window.setInterval(() => { heartbeat(); publishDisplay(true); }, 15_000);
    return () => { a(); b(); clearTimeout(t); clearInterval(iv); clearInterval(hb); };
  }, []);
  return null;
}
