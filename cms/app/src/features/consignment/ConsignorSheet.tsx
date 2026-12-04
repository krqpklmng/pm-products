import { useState } from "react";
import type { Consignor } from "@pm/shared";
import { Button, Field, Sheet, toast } from "@pm/ui";
import { saveConsignor } from "@/data/consignWrites";

/** Add or edit a consignor: name, contact, note, active. */
export function ConsignorSheet({ ex, onClose }: { ex: Consignor | null; onClose: () => void }) {
  const [f, setF] = useState({ name: ex?.name ?? "", contact: ex?.contact ?? "", note: ex?.note ?? "", active: ex?.active ?? true });
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const set = (v: Partial<typeof f>) => { setF({ ...f, ...v }); setErr(""); };
  async function save() {
    try { setBusy(true); await saveConsignor(ex, f); toast(ex ? "Consignor saved" : "Consignor added"); onClose(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Sheet open onClose={onClose} title={ex ? "Edit consignor" : "Add consignor"} footer={<Button className="w-full" busy={busy} onClick={() => void save()}>{ex ? "Save" : "Add consignor"}</Button>}>
      <div className="grid gap-4">
        <Field label="Name" value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Marco Reyes" />
        <Field label="Contact (optional)" value={f.contact} onChange={(e) => set({ contact: e.target.value })} placeholder="0917 555 0101" />
        <Field label="Note (optional)" value={f.note} onChange={(e) => set({ note: e.target.value })} />
        {ex ? <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={f.active} onChange={(e) => set({ active: e.target.checked })} />
          <span>Active<span className="block text-[13px] text-muted">Inactive consignors are hidden from new deliveries.</span></span>
        </label> : null}
        {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
      </div>
    </Sheet>
  );
}
