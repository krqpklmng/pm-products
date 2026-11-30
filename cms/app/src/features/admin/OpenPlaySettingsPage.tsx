import { useEffect, useState } from "react";
import { peso } from "@pm/shared";
import { Banner, Button, Card, Field, Icon, toast } from "@pm/ui";
import { useLive } from "@/data/live";
import { startOpenPlay, useOP } from "@/data/openplay";
import { saveOpenPlaySettings } from "@/data/opWrites";
import { useTabLevel } from "@/lib/useTab";
import { useModuleActive } from "@/lib/modules";
import { fromCentavos, toCentavos } from "@/lib/money";
import { AdminPage, SectionTitle } from "./AdminPage";

const CLUB = /^https:\/\/(www\.)?reclub\.co\/clubs\/@[^/?#]+/i;

/** Settings › Open Play: the venue's Reclub club link and member prices for Reclub fees. */
export default function OpenPlaySettingsPage() {
  const ro = useTabLevel("a_op") !== "edit";
  const licensed = useModuleActive("openPlay");
  const tenant = useLive((s) => s.tenant);
  const { cfg, rules } = useOP();
  const [url, setUrl] = useState("");
  const [rows, setRows] = useState<{ from: string; to: string }[]>([]);
  useEffect(() => { if (tenant) startOpenPlay(tenant); }, [tenant]);
  useEffect(() => setUrl(cfg.clubUrl ?? ""), [cfg.clubUrl]);
  useEffect(() => setRows(rules.map((r) => ({ from: fromCentavos(r.from), to: fromCentavos(r.to) }))), [rules]);
  if (!licensed) return <AdminPage><Banner icon="sports_tennis">Open Play isn't in your plan. Contact PickleManage to add it.</Banner></AdminPage>;

  const bad = url.trim() && !CLUB.test(url.trim());
  const parsed = rows.map((r) => ({ from: toCentavos(r.from), to: toCentavos(r.to) }));
  const rowErr = parsed.some((r) => r.from <= 0 || r.to < 0) ? "Fill in both prices on every row." : new Set(parsed.map((r) => r.from)).size !== parsed.length ? "Each Reclub fee can only have one member price." : "";

  return (
    <AdminPage readOnly={ro}>
      <section>
        <SectionTitle>Reclub club</SectionTitle>
        <Card className="p-5">
          <Field label="Club page link" value={url} disabled={ro} onChange={(e) => setUrl(e.target.value)} placeholder="https://reclub.co/clubs/@yourclub" inputMode="url" autoComplete="off"
            error={bad ? "Use your club's page link, like https://reclub.co/clubs/@yourclub." : undefined}
            hint="Open Play reads today's sessions, players and per-player fee from this page." />
        </Card>
      </section>
      <section>
        <SectionTitle action={ro ? null : <Button variant="tinted" onClick={() => setRows((r) => [...r, { from: "", to: "" }])}><Icon name="add" />Add price</Button>}>Member prices</SectionTitle>
        <Card className="divide-y divide-border overflow-hidden">
          {rows.map((r, i) => (
            <div key={i} className="flex flex-wrap items-end gap-3 p-4">
              <Field label="Reclub fee" className="w-36" inputMode="decimal" value={r.from} disabled={ro} onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, from: e.target.value } : y)))} />
              <Icon name="arrow_forward" className="mb-3.5 text-muted" />
              <Field label="Member pays" className="w-36" inputMode="decimal" value={r.to} disabled={ro} onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, to: e.target.value } : y)))} />
              {ro ? null : <button aria-label="Remove price" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} className="mb-1 grid size-11 place-items-center rounded-full text-muted hover:bg-fill"><Icon name="delete" /></button>}
            </div>
          ))}
          {!rows.length ? <p className="p-4 text-muted">No member prices. Members pay the Reclub fee.</p> : null}
        </Card>
        <p className="mt-2 text-sm text-muted">When a member's session fee on Reclub matches a row, the POS charges the member price instead{parsed[0] && parsed[0].from > 0 ? `, for example ${peso(parsed[0].from)} becomes ${peso(parsed[0].to)}` : ""}.</p>
        {rowErr ? <p className="mt-2 text-sm text-danger">{rowErr}</p> : null}
      </section>
      {ro ? null : (
        <div><Button disabled={!!bad || !!rowErr} onClick={() => { saveOpenPlaySettings(url, parsed); toast("Open Play settings saved"); }}>Save Open Play settings</Button></div>
      )}
    </AdminPage>
  );
}
