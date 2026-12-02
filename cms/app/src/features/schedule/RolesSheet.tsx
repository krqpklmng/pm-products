import { useState } from "react";
import { ROLE_COLORS, type DutyRole, type RosterShift } from "@pm/shared";
import { Button, Field, Icon, Sheet, toast } from "@pm/ui";
import { deleteRole, saveRole } from "@/data/roster";

/** Manager's list of duty roles (labels for shifts, not permissions). */
export function RolesSheet({ open, onClose, roles, shifts }: { open: boolean; onClose: () => void; roles: DutyRole[]; shifts: RosterShift[] }) {
  const [f, setF] = useState<{ id?: string; name: string; color: string } | null>(null);
  const used = (id: string) => shifts.filter((s) => s.roleId === id);
  const save = async () => {
    if (!f?.name.trim()) return;
    try { await saveRole(f); setF(null); } catch { toast("Couldn't save the role. Try again.", "error"); }
  };
  const del = async (r: DutyRole) => {
    const n = used(r.id).length;
    if (!window.confirm(n ? `${n} shifts in view use ${r.name}. They become "No role". Delete it?` : `Delete ${r.name}?`)) return;
    try { await deleteRole(r, used(r.id).map((s) => s.id)); } catch { toast("Couldn't delete the role. Try again.", "error"); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Duty roles" footer={f ? <><Button variant="plain" onClick={() => setF(null)}>Cancel</Button><Button onClick={save} disabled={!f.name.trim()}>Save role</Button></> : <Button onClick={() => setF({ name: "", color: ROLE_COLORS[roles.length % ROLE_COLORS.length]! })}><Icon name="add" />Add role</Button>}>
      <p className="mb-3 text-[14px] text-muted">Labels for shifts, like frontdesk or queueing. A shift doesn't need one.</p>
      {f ? (
        <div className="space-y-3">
          <Field label="Role name" value={f.name} maxLength={30} autoFocus onChange={(e) => setF({ ...f, name: e.target.value })} />
          <div role="radiogroup" aria-label="Colour" className="flex gap-2">{ROLE_COLORS.map((c) => <button key={c} role="radio" aria-checked={f.color === c} aria-label={c} onClick={() => setF({ ...f, color: c })} className={`size-9 rounded-full ${f.color === c ? "ring-2 ring-ink ring-offset-2" : ""}`} style={{ background: c }} />)}</div>
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {roles.map((r) => (
            <li key={r.id} className="flex min-h-14 items-center gap-3">
              <span className="size-6 rounded-md" style={{ background: r.color }} /><span className="flex-1 font-semibold">{r.name}</span>
              <button aria-label={`Edit ${r.name}`} onClick={() => setF({ id: r.id, name: r.name, color: r.color })} className="grid size-10 place-items-center text-muted"><Icon name="edit" size={20} /></button>
              <button aria-label={`Delete ${r.name}`} onClick={() => del(r)} className="grid size-10 place-items-center text-danger"><Icon name="delete" size={20} /></button>
            </li>))}
          {!roles.length ? <li className="py-6 text-center text-muted">No roles yet.</li> : null}
        </ul>
      )}
    </Sheet>
  );
}
