import { create } from "zustand";
import { useNavigate } from "react-router";
import { buildReport, dateKey, type OpReport } from "@pm/shared";
import { Banner, Button, Sheet } from "@pm/ui";
import { useLive } from "@/data/live";
import { useOP } from "@/data/openplay";
import { endActiveSession, liveMatches, stillIn } from "@/data/queueWrites";
import { useOpReportOn } from "@/lib/modules";
import { useTabLevel } from "@/lib/useTab";
import { useNow } from "./useNow";

const useEnd = create<{ ask: boolean; done: { label: string; report: OpReport | null } | null }>(() => ({ ask: false, done: null }));
/** The only way to end a session: Queuing and Open Play both open this. */
export const askEndSession = () => useEnd.setState({ ask: true, done: null });
const mins = (ms: number) => `${Math.round(ms / 60000)} min`;

function endNow(id: string, label: string) {
  const { paid, queue, matches } = useOP.getState(), a = useOP.getState().active;
  if (a?.id !== id) return useEnd.setState({ ask: false });
  const now = Date.now(), all = Object.values(paid);
  let report: OpReport | null = null;
  // numbers as of now: games in progress count as played, like the End write
  try { report = buildReport({ runs: [{ ...a, dateKey: dateKey(), status: "ended", endedAt: now }], slots: all, matches: matches.map((m) => (m.sessionId === id && m.status === "playing" ? { ...m, status: "done" as const, endedAt: now } : m)), queue, accounts: useLive.getState().customers, now }); } catch { /* the summary is optional, ending is not */ }
  endActiveSession();
  useEnd.setState({ ask: false, done: { label, report } });
}

/** Mounted once in the app shell, so the summary stays when Queuing turns empty. */
export function EndSessionSheet() {
  const { ask, done } = useEnd(), a = useOP((s) => s.active), close = () => useEnd.setState({ ask: false, done: null }), nav = useNavigate();
  const level = useTabLevel("a_an"), reportOn = useOpReportOn(), canReport = level !== "hide" && reportOn;
  useOP((s) => s.matches); useOP((s) => s.paid); useNow(5000);
  if (done) {
    const r = done.report, link = r && canReport;
    return (
      <Sheet key="done" open onClose={close} title={`${done.label} ended`} footer={<>{link ? <Button variant="plain" onClick={close}>Close</Button> : null}<Button onClick={() => { close(); if (link) void nav(`/admin/a_an?view=openplay&s=${encodeURIComponent(r.id)}`); }}>{link ? "View full report" : "Close summary"}</Button></>}>
        {r ? (
          <dl className="divide-y divide-line">
            {([["Players", r.checkedIn], ["Games", r.games.length], ["Average games", r.avgGames.toFixed(1)], ["Typical wait", r.medianWaitMs == null ? "None" : mins(r.medianWaitMs)], ["Longest wait", r.longest ? `${mins(r.longest.longestMs)}, ${r.longest.name}` : "None"]] as [string, string | number][]).map(([k, v]) => (
              <div key={k} className="flex min-h-11 items-center justify-between gap-4 py-1.5"><dt className="text-muted">{k}</dt><dd className="num text-right font-semibold">{v}</dd></div>))}
          </dl>
        ) : <p className="text-muted">No one checked in, so there is nothing to sum up.</p>}
      </Sheet>
    );
  }
  if (!ask || !a) return null;
  const L = liveMatches(), playing = L.filter((m) => m.status === "playing").length, cancelled = L.length - playing, inN = stillIn().length;
  return (
    <Sheet key="ask" open onClose={close} title="End this session?" footer={<><Button variant="plain" onClick={close}>Keep session</Button><Button variant="danger" onClick={() => endNow(a.id, a.label)}>End session</Button></>}>
      <div className="grid gap-3">
        <p className="font-medium">{a.label}</p>
        {playing ? <Banner kind="warn" icon="sports_tennis">{playing} game{playing === 1 ? " is" : "s are"} still playing. {playing === 1 ? "It ends" : "They end"} now and count{playing === 1 ? "s" : ""} as played.</Banner> : null}
        {inN ? <p>{inN} player{inN === 1 ? "" : "s"} still checked in will be checked out.</p> : null}
        <p className="text-muted">{cancelled ? `${cancelled} called or lined-up match${cancelled === 1 ? " is" : "es are"} cancelled. ` : ""}The queue stops and the TV clears. Payments stay. If you end it by mistake, activate it again today and these players go back in the queue.</p>
      </div>
    </Sheet>
  );
}
