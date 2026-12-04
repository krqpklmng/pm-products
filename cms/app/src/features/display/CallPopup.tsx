import { useEffect, useRef, useState } from "react";
import { newCalls, type DisplayCourt } from "@pm/shared";
import { Icon } from "@pm/ui";
import { Player } from "./DisplayPage";

const SHOW_MS = 6000;
type Item = { c: DisplayCourt; id: number };
let seq = 0;

/** Full-screen "Now calling" for each court called while this TV is watching, one at a time, 6 s each. */
export function CallPopup({ courts }: { courts: DisplayCourt[] }) {
  const prev = useRef<DisplayCourt[] | null>(null);
  const [queue, setQueue] = useState<Item[]>([]);
  const cur = queue[0];

  useEffect(() => {
    const fresh = newCalls(prev.current, courts);
    prev.current = courts;
    setQueue((q) => {
      let out = q;
      for (const c of fresh) {
        const i = out.findIndex((x) => x.c.n === c.n);
        // call again: a new id on the head restarts its 6 s; a court already waiting keeps its place
        out = i < 0 ? [...out, { c, id: ++seq }] : out.map((x, k) => (k === i ? { c, id: k === 0 ? ++seq : x.id } : x));
      }
      // undone calls drop out; a game that started on its call may finish its 6 s
      return out.filter((x) => courts.some((c) => c.n === x.c.n && c.calledAt === x.c.calledAt && c.status !== "free"));
    });
  }, [courts]);

  useEffect(() => {
    if (!cur) return;
    const t = setTimeout(() => setQueue((q) => (q[0]?.id === cur.id ? q.slice(1) : q)), SHOW_MS);
    return () => clearTimeout(t);
  }, [cur?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!cur) return null;
  const c = cur.c, more = queue.length - 1;
  return (
    <div className="tv-cp" role="alert">
      <div className="tv-cp-card" key={cur.id}>
        <div className="tv-cp-court"><small>Court</small><b className="num">{c.n}</b></div>
        <div className="tv-cp-who">
          <div className="tv-cp-k"><Icon name="campaign" size={32} />Now calling</div>
          <div className="tv-cp-teams">
            {c.t1.map((p, i) => <Player key={"a" + i} p={p} />)}
            {c.noTeams ? null : <div className="tv-vs">vs</div>}
            {c.t2.map((p, i) => <Player key={"b" + i} p={p} />)}
          </div>
          <div className="tv-cp-foot"><span>Please go to <b>Court {c.n}</b></span>{more > 0 ? <span>{more} more call{more === 1 ? "" : "s"}</span> : null}</div>
        </div>
        <div className="tv-cp-bar" />
      </div>
    </div>
  );
}
