import { useState } from "react";
import type { TvSettings } from "@pm/shared";
import { Button, Icon, Segmented, Sheet, toast } from "@pm/ui";
import { readLogo, saveTvSettings } from "@/data/tv";

const Label = ({ children }: { children: React.ReactNode }) => <div className="mb-2 text-[13px] font-semibold text-muted">{children}</div>;

/** How the TV display looks: theme, court layout, up next, waits and logo. */
export function TvSettingsSheet({ tenant, tv, onClose }: { tenant: string; tv: TvSettings; onClose: () => void }) {
  const [v, setV] = useState(tv);
  const [busy, setBusy] = useState(false);
  async function pick(f?: File) {
    if (!f) return;
    try { const logo = await readLogo(f); setV((x) => ({ ...x, logo })); } catch (e) { toast((e as Error).message, "error"); }
  }
  async function save() {
    setBusy(true);
    try { await saveTvSettings(tenant, v); toast("TV settings saved", "ok"); onClose(); }
    catch (e) { toast(`TV settings didn't save: ${(e as Error).message}`, "error"); setBusy(false); }
  }
  return (
    <Sheet open onClose={onClose} title="TV settings" footer={<Button className="w-full" busy={busy} onClick={() => void save()}>Save TV settings</Button>}>
      <div className="grid gap-5">
        <div><Label>Theme</Label><Segmented label="Theme" value={v.theme} onChange={(theme) => setV({ ...v, theme })} options={[["light", "Light"], ["dark", "Dark"]]} /></div>
        <div><Label>Court layout</Label><Segmented label="Court layout" value={v.layout} onChange={(layout) => setV({ ...v, layout })} options={[["auto", "Auto"], ["rows", "Rows"], ["cols", "Columns"]]} />
          <p className="mt-1.5 text-[13px] text-muted">{v.layout === "auto" ? "Fits the courts to the screen." : v.layout === "rows" ? "Courts 1 and 2 side by side." : "Court 2 below court 1."}</p></div>
        <div><Label>Up next</Label><Segmented label="Up next" value={v.showNext ? "1" : "0"} onChange={(x) => setV({ ...v, showNext: x === "1" })} options={[["1", "Show"], ["0", "Hide"]]} /></div>
        <div><Label>Pop-up when players are called</Label><Segmented label="Pop-up when players are called" value={v.callPopup ? "1" : "0"} onChange={(x) => setV({ ...v, callPopup: x === "1" })} options={[["1", "Show"], ["0", "Hide"]]} /></div>
        <div><Label>Average wait</Label><Segmented label="Average wait" value={v.showWait ? "1" : "0"} onChange={(x) => setV({ ...v, showWait: x === "1" })} options={[["1", "Show"], ["0", "Hide"]]} /></div>
        <div><Label>Logo</Label>
          <div className="flex flex-wrap items-center gap-3">
            {v.logo ? <img src={v.logo} alt="TV logo" className="size-16 rounded-[var(--radius-field)] border border-border object-contain" /> : null}
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-btn)] bg-accent-soft px-5 font-semibold text-accent focus-within:outline-2 focus-within:outline-accent">
              <Icon name="image" />{v.logo ? "Change logo" : "Choose logo"}
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {v.logo ? <Button variant="plain" className="!text-danger" onClick={() => setV({ ...v, logo: null })}>Remove logo</Button> : null}
          </div></div>
        <p className="text-[13px] text-muted">Anyone with the TV link can see the names, photos and levels on it.</p>
      </div>
    </Sheet>
  );
}
