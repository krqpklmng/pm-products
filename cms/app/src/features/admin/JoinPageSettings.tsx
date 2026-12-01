import { useState } from "react";
import { emailOk, todayISO, type JoinSettings } from "@pm/shared";
import { Button, Card, Field, Icon, toast } from "@pm/ui";
import { useBK } from "@/data/bookings";
import { saveJoinPage } from "@/data/bookingPage";
import { useLive } from "@/data/live";
import { SectionTitle } from "./AdminPage";

const J0: JoinSettings = { on: false, address: "", dpoName: "", dpoEmail: "", dpoPhone: "" };

/** First-visit sign-up page: on/off, the two links (QR and tablet), and the details its privacy notice shows. */
export function JoinPageSettings({ readOnly }: { readOnly: boolean }) {
  const saved = useBK((s) => s.pub.join) as JoinSettings | undefined, ready = useBK((s) => s.pubReady);
  const tenant = useLive((s) => s.tenant);
  const [edit, setEdit] = useState<JoinSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const j: JoinSettings = edit ?? { ...J0, ...saved };
  const set = (x: Partial<JoinSettings>) => setEdit({ ...j, ...x });
  const url = `${location.origin}/${tenant}/join`;
  const privacyChanged = (["address", "dpoName", "dpoEmail", "dpoPhone"] as const).some((k) => (j[k] ?? "") !== (saved?.[k] ?? ""));

  async function save() {
    if (j.dpoEmail?.trim() && !emailOk(j.dpoEmail)) return toast("Check the privacy contact email.", "error");
    if (j.on && !j.dpoEmail?.trim() && !j.dpoPhone?.trim()) return toast("Add a privacy contact email or mobile. The privacy notice needs a way to reach you.", "error");
    setBusy(true);
    const clean: JoinSettings = { on: j.on, address: j.address?.trim() || null, dpoName: j.dpoName?.trim() || null, dpoEmail: j.dpoEmail?.trim() || null, dpoPhone: j.dpoPhone?.trim() || null,
      updatedOn: privacyChanged || !saved?.updatedOn ? todayISO() : saved.updatedOn };
    try { await saveJoinPage(clean); setEdit(null); toast("Sign-up page saved"); }
    catch (e) { toast(`Not saved: ${(e as Error).message}`, "error"); }
    setBusy(false);
  }
  const copy = (u: string) => void navigator.clipboard.writeText(u).then(() => toast("Link copied"), () => toast(u));

  return (
    <section>
      <SectionTitle>Sign-up page</SectionTitle>
      <Card className="space-y-4 p-5">
        <label className="flex min-h-11 items-start gap-2.5">
          <input type="checkbox" disabled={readOnly} className="mt-0.5 size-5 accent-[var(--color-accent)]" checked={j.on} onChange={(e) => set({ on: e.target.checked })} />
          <span>Let first-time players fill in their own details<span className="block text-sm text-muted">They get a walk-in account (no credit). Staff see a hint when it looks like someone already on file.</span></span>
        </label>
        {j.on && saved?.on ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {([["qr_code_2", "For a QR code", "Players open it on their own phone.", url], ["tablet", "For a venue tablet", "Clears itself after each player.", `${url}?tablet`]] as const).map(([icon, t, d, u]) => (
              <div key={u} className="rounded-[var(--radius-field)] bg-bg p-3">
                <p className="flex items-center gap-1.5 font-medium"><Icon name={icon} size={20} />{t}</p>
                <p className="text-[13px] text-muted">{d}</p>
                <p className="mt-1.5 truncate text-[13px]" title={u}>{u}</p>
                <div className="mt-1 flex gap-1">
                  <button className="min-h-10 rounded-full px-2.5 text-[14px] font-semibold text-accent hover:bg-fill" onClick={() => copy(u)}>Copy link</button>
                  <a className="inline-flex min-h-10 items-center rounded-full px-2.5 text-[14px] font-semibold text-accent hover:bg-fill" href={u} target="_blank" rel="noreferrer">Open</a>
                </div>
              </div>
            ))}
          </div>
        ) : null}
        <div>
          <p className="font-medium">Privacy notice details</p>
          <p className="mb-3 text-[13px] text-muted">Shown in the privacy notice under the Data Privacy Act (RA 10173). Players' details are kept for 12 months after their last visit.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Venue address" className="sm:col-span-2" value={j.address ?? ""} onChange={(e) => set({ address: e.target.value })} disabled={readOnly} />
            <Field label="Data Protection Officer" value={j.dpoName ?? ""} onChange={(e) => set({ dpoName: e.target.value })} disabled={readOnly} hint="The person who handles privacy requests." />
            <Field label="Privacy contact email" type="email" value={j.dpoEmail ?? ""} onChange={(e) => set({ dpoEmail: e.target.value })} disabled={readOnly} />
            <Field label="Privacy contact mobile" inputMode="tel" value={j.dpoPhone ?? ""} onChange={(e) => set({ dpoPhone: e.target.value })} disabled={readOnly} placeholder="0917 123 4567" />
          </div>
        </div>
        {readOnly ? null : <div className="flex justify-end"><Button busy={busy} disabled={!ready || !edit} onClick={() => void save()}>Save sign-up page</Button></div>}
      </Card>
    </section>
  );
}
