import { useState } from "react";
import { Button, Field, Sheet, toast } from "@pm/ui";
import { useSession } from "@/stores/session";
import { confirmPassword, googleError, googleOf, linkGoogle, unlinkGoogle } from "@/lib/googleAuth";

/** Link or unlink the Google account that can sign in to this staff login. Both need the password first. */
export function GoogleLinkSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const user = useSession((s) => s.user);
  const [password, setPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const google = googleOf(user);
  const close = () => { setPassword(""); setConfirmed(false); setErr(""); onClose(); };

  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setErr("");
    try { await fn(); } catch (e) { setErr(googleError(e)); } finally { setBusy(false); }
  }
  // Separate tap for the popup: browsers block one that opens after waiting for the password check.
  const next = () => user && void run(async () => {
    await confirmPassword(user, password);
    setPassword("");
    if (google) { await unlinkGoogle(user); toast("Google account removed"); close(); } else setConfirmed(true);
  });
  const link = () => user && void run(async () => { await linkGoogle(user); toast("Google account linked"); close(); });

  return (
    <Sheet open={open} onClose={close} title="Google sign-in" footer={<>
      <Button variant="plain" onClick={close}>Cancel</Button>
      {confirmed ? <Button busy={busy} onClick={link}>Choose Google account</Button>
        : <Button busy={busy} disabled={!password} onClick={next}>{google ? "Remove Google account" : "Check password"}</Button>}
    </>}>
      <div className="space-y-4">
        <p className="text-muted">{google ? <>Linked to <b className="text-ink">{google.email}</b>. Your password keeps working after you remove it.</>
          : confirmed ? "Password confirmed. Choose the Google account to use for this login."
          : "Link your own Google account so you can sign in without typing your username and password. Use this only for a login that isn't shared."}</p>
        {confirmed ? null : (
          <form onSubmit={(e) => { e.preventDefault(); if (password && !busy) next(); }}>
            <Field label="Your password" type="password" autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); setErr(""); }} />
          </form>
        )}
        {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
      </div>
    </Sheet>
  );
}
