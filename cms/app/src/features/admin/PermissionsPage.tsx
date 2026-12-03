import { useEffect, useState } from "react";
import { serverTimestamp, writeBatch } from "firebase/firestore";
import { ADMIN_TABS, COACH_KEYS, coachPerm, DEFAULTS, moduleState, perm, POS_TABS, ROLES, TAB_MODULE, type CoachKey, type Level, type Matrix } from "@pm/shared";
import { Button, Card, toast } from "@pm/ui";
import { db } from "@/firebase/init";
import { ref, useLive } from "@/data/live";
import { audit } from "@/data/writes";
import { useSession } from "@/stores/session";
import { useTabLevel } from "@/lib/useTab";
import { AdminPage } from "./AdminPage";

const EDITABLE = ROLES.filter(([r]) => r !== "superadmin");
const LV: [Level, string][] = [["hide", "Hidden"], ["view", "View"], ["edit", "Edit"]];

export default function PermissionsPage() {
  const ro = useTabLevel("a_perm") !== "edit";
  const tenant = useLive((s) => s.tenant)!;
  const { matrix, license, now } = useSession();
  const [m, setM] = useState<Matrix>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => setM(matrix ?? {}), [matrix]);
  const set = (role: string, tab: string, v: Level) => setM({ ...m, [role]: { ...(m[role] ?? {}), [tab]: v } });
  // Coaches has four permissions of its own in place of one row
  type Row = { k: string; label: string; g: string; mod: string };
  const rows: Row[] = [...POS_TABS.map(([k, label]): Row => ({ k, label, g: "Front desk", mod: TAB_MODULE[k] })),
    ...ADMIN_TABS.flatMap(([k, label]): Row[] => k === "a_coach" ? COACH_KEYS.map(([c, l]) => ({ k: c, label: `Coaches: ${l}`, g: "Admin", mod: "coaches" })) : [{ k, label: k === "a_payset" ? "Payroll settings" : label, g: "Admin", mod: TAB_MODULE[k] }])];
  const lv = (r: string, k: string): Level => COACH_KEYS.some(([c]) => c === k) ? coachPerm(m, r, k as CoachKey) : perm(m, r, k);

  async function save() {
    setBusy(true);
    try {
      const full: Matrix = Object.fromEntries(EDITABLE.map(([r]) => [r, Object.fromEntries(rows.map(({ k }) => [k, lv(r, k)]))]));
      const b = writeBatch(db);
      b.set(ref(tenant, "settings", "permissions"), { matrix: full, updatedAt: serverTimestamp() });
      audit(b, "permissions updated", null, "staff", "settings", "permissions");
      await b.commit();
      toast("Permissions saved");
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }

  return (
    <AdminPage readOnly={ro} intro="Choose what each role can see and change. The superadmin can always do everything. Tabs your plan doesn't include stay hidden.">
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-[15px]">
          <thead><tr className="border-b border-line"><th className="px-4 py-3 font-medium text-muted">Tab</th>{EDITABLE.map(([r, l]) => <th key={r} className="px-2 py-3 font-medium text-muted">{l}</th>)}</tr></thead>
          <tbody>
            {rows.map(({ k, label, g, mod }, i) => {
              const off = moduleState(license, mod, now) === "absent";
              return (
                <tr key={k} className={`border-b border-border last:border-0 ${off ? "opacity-45" : ""}`}>
                  <td className="px-4 py-2">{i === 0 || rows[i - 1]!.g !== g ? <span className="block text-[13px] text-muted">{g}</span> : null}{label}{off ? <span className="ml-1 text-[13px] text-muted">(not in plan)</span> : null}</td>
                  {EDITABLE.map(([r]) => (
                    <td key={r} className="px-2 py-2">
                      <select aria-label={`${label} for ${r}`} disabled={ro || off} value={lv(r, k)} onChange={(e) => set(r, k, e.target.value as Level)}
                        className={`min-h-10 w-full rounded-[10px] px-2 text-sm outline-none ring-accent focus:ring-2 ${lv(r, k) === "edit" ? "bg-accent-soft text-accent" : lv(r, k) === "view" ? "bg-fill" : "bg-fill text-muted"}`}>
                        {LV.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      {ro ? null : <div className="flex justify-end gap-2"><Button variant="plain" onClick={() => setM(DEFAULTS as Matrix)}>Reset to defaults</Button><Button busy={busy} onClick={() => void save()}>Save permissions</Button></div>}
    </AdminPage>
  );
}
