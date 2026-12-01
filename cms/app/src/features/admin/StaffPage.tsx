import { useState } from "react";
import { ROLES, roleName } from "@pm/shared";
import { Button, Card, Field, Icon, Select, Sheet, toast } from "@pm/ui";
import { col, useLive } from "@/data/live";
import { useLiveQuery } from "@/data/useQuery";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/stores/session";
import { useTabLevel } from "@/lib/useTab";
import { AdminPage } from "./AdminPage";

interface Staff { name?: string; username?: string; role: string; active: boolean }
const ERR: Record<string, string> = {
  staff_limit: "Your plan's staff limit is reached. Turn someone off or ask PickleManage for more logins.",
  username_taken: "That username is already used at this venue.", bad_username: "Use lowercase letters, numbers, dots or dashes.",
  weak_password: "Use at least 6 characters.", not_allowed: "Only the owner or superadmin can manage staff.",
  license_inactive: "Your subscription isn't active.", cannot_deactivate_self: "You can't turn off your own login.",
};
const msg = (e: unknown) => (e instanceof ApiError ? ERR[e.code] ?? `Couldn't save (${e.code}).` : "No connection. Try again when you're online.");

export default function StaffPage() {
  const ro = useTabLevel("a_staff") !== "edit";
  const tenant = useLive((s) => s.tenant)!;
  const me = { uid: useSession((s) => s.user?.uid), role: useSession((s) => s.claims?.r ?? "") };
  const limit = useSession((s) => s.license?.limits.staff);
  const staff = useLiveQuery<Staff>(col(tenant, "staff"), [tenant]);
  const [edit, setEdit] = useState<(Staff & { id: string }) | "new" | null>(null);
  const active = staff.rows.filter((s) => s.active && s.role !== "coach").length;
  const list = [...staff.rows].sort((a, b) => Number(b.active) - Number(a.active) || (a.name ?? "").localeCompare(b.name ?? ""));
  return (
    <AdminPage readOnly={ro} intro={<>Staff sign in with venue code <b className="text-ink">{tenant}</b>, their username and password.{limit ? <> {active} of {limit} logins in use.</> : null} Coach logins are added in Coaches and don't count here.</>}>
      {ro ? null : <div className="flex justify-end"><Button onClick={() => setEdit("new")} disabled={!!limit && active >= limit}><Icon name="person_add" />Add staff</Button></div>}
      {staff.error ? <p className="text-danger">{staff.error}</p> : null}
      <Card className="divide-y divide-border overflow-hidden">
        {list.map((s) => (
          <button key={s.id} onClick={() => setEdit(s)} className={`flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-bg ${s.active ? "" : "opacity-55"}`}>
            <div className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft font-semibold text-accent">{(s.name || s.username || "?").slice(0, 1).toUpperCase()}</div>
            <div className="min-w-0 flex-1"><p className="truncate font-medium">{s.name || s.username || "Staff"}{s.id === me.uid ? " (you)" : ""}</p><p className="truncate text-sm text-muted">{s.username ?? "V1 login"}, {roleName(s.role)}{s.active ? "" : ", turned off"}</p></div>
            <Icon name="chevron_right" className="text-muted" />
          </button>
        ))}
      </Card>
      {edit ? <StaffSheet key={edit === "new" ? "new" : edit.id} staff={edit === "new" ? null : edit} ro={ro} myRole={me.role} isMe={edit !== "new" && edit.id === me.uid} onClose={() => setEdit(null)} /> : null}
    </AdminPage>
  );
}

function StaffSheet({ staff, ro, myRole, isMe, onClose }: { staff: (Staff & { id: string }) | null; ro: boolean; myRole: string; isMe: boolean; onClose: () => void }) {
  const [name, setName] = useState(staff?.name ?? "");
  const [username, setUsername] = useState(staff?.username ?? "");
  const [role, setRole] = useState(staff?.role ?? "cashier");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const roles = ROLES.filter(([r]) => r !== "coach" && (r !== "superadmin" || myRole === "superadmin"));
  async function run(body: Record<string, unknown>, path: string, ok: string) {
    setBusy(true);
    try { await api(path, body); toast(ok); onClose(); } catch (e) { toast(msg(e), "error"); } finally { setBusy(false); }
  }
  if (!staff) {
    return (
      <Sheet open onClose={onClose} title="Add staff" footer={<><Button variant="plain" onClick={onClose}>Cancel</Button><Button busy={busy} disabled={!username.trim() || password.length < 6} onClick={() => void run({ name: name.trim(), username: username.trim().toLowerCase(), password, role }, "/staff/create", `${name.trim() || username} added`)}>Add staff</Button></>}>
        <div className="space-y-4">
          <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <Field label="Username" value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" hint="Lowercase, no spaces. They type this to sign in." />
          <Field label="Password" value={password} onChange={(e) => setPassword(e.target.value)} hint="At least 6 characters." />
          <Select label="Role" value={role} onChange={(e) => setRole(e.target.value)}>{roles.map(([r, l]) => <option key={r} value={r}>{l}</option>)}</Select>
        </div>
      </Sheet>
    );
  }
  const changed = role !== staff.role || name.trim() !== (staff.name ?? "");
  return (
    <Sheet open onClose={onClose} title={staff.name || staff.username || "Staff"}
      footer={ro ? <Button onClick={onClose}>Close</Button> : <>
        {isMe ? null : <Button variant="plain" className="mr-auto" busy={busy} onClick={() => void run({ uid: staff.id, active: !staff.active }, "/staff/update", staff.active ? "Login turned off" : "Login turned on")}>{staff.active ? "Turn off login" : "Turn on login"}</Button>}
        <Button variant="plain" onClick={onClose}>Cancel</Button>
        <Button busy={busy} disabled={!changed && password.length === 0 || (password.length > 0 && password.length < 6)} onClick={() => void run({ uid: staff.id, role, name: name.trim() || undefined, ...(password ? { password } : {}) }, "/staff/update", "Staff saved")}>Save</Button>
      </>}>
      <fieldset disabled={ro} className="space-y-4">
        <p className="text-muted">Username <b className="text-ink">{staff.username ?? "(V1 login)"}</b></p>
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <Select label="Role" value={role} onChange={(e) => setRole(e.target.value)} disabled={isMe || (staff.role === "superadmin" && myRole !== "superadmin")}>{(staff.role === "superadmin" && myRole !== "superadmin" ? ROLES : roles).map(([r, l]) => <option key={r} value={r}>{l}</option>)}</Select>
        <Field label="New password (optional)" value={password} onChange={(e) => setPassword(e.target.value)} hint="Leave blank to keep the current password." />
      </fieldset>
    </Sheet>
  );
}
