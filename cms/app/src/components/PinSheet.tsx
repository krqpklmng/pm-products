import { useMemo, useState } from "react";
import { dateKey, isPinForToday, PinGuard } from "@pm/shared";
import { Button, Field, Sheet } from "@pm/ui";
import { useLive } from "@/data/live";

const guard = new PinGuard();

/** Asks for today's PIN (from an admin) and a reason. Works offline: the hash is cached. */
export function PinSheet({ open, title, detail, onClose, onApproved, confirmLabel = "Approve" }: { open: boolean; title: string; detail?: React.ReactNode; onClose: () => void; onApproved: (reason: string) => void; confirmLabel?: string }) {
  const pin = useLive((s) => s.pin);
  const [code, setCode] = useState("");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const today = useMemo(() => dateKey(), [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => { setCode(""); setReason(""); setErr(""); onClose(); };
  async function go() {
    setErr("");
    if (!reason.trim()) return setErr("Add a reason.");
    if (!isPinForToday(pin, today)) return setErr("No PIN made today. Ask an admin to make one in Settings, General.");
    setBusy(true);
    const r = await guard.check(code, pin!);
    setBusy(false);
    if (r === "locked") return setErr("Too many wrong tries. Wait a minute, then try again.");
    if (r === "wrong") return setErr("That PIN isn't today's PIN.");
    const why = reason.trim();
    setCode(""); setReason("");
    onApproved(why);
  }
  return (
    <Sheet open={open} onClose={close} title={title} footer={<><Button variant="plain" onClick={close}>Cancel</Button><Button busy={busy} onClick={() => void go()} disabled={code.length < 6}>{confirmLabel}</Button></>}>
      <div className="space-y-4">
        {detail ? <div className="text-muted">{detail}</div> : null}
        <Field label="Today's PIN" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} hint="Ask an admin for today's 6-digit PIN." />
        <Field label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
      </div>
    </Sheet>
  );
}
