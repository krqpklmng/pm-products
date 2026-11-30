import { useState } from "react";
import { signInWithPopup } from "firebase/auth";
import { Button, Field, FullScreenMessage, toast, Toaster } from "@pm/ui";
import { auth, google } from "../firebase";
import { api } from "../lib/api";
import { logout, useOwner } from "../lib/owner";

export function SignIn() {
  const [busy, setBusy] = useState(false);
  return (
    <main className="grid min-h-dvh place-items-center px-5">
      <div className="w-full max-w-[360px]">
        <img src="/icon.svg" alt="" className="mb-6 size-12" />
        <h1 className="text-[length:var(--text-title)] font-semibold tracking-[-0.02em]">PickleManage Licensing</h1>
        <p className="mt-1.5 text-muted">Manage clients, packages and renewals.</p>
        <Button className="mt-8 w-full" busy={busy} onClick={async () => { setBusy(true); try { await signInWithPopup(auth, google); } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); } }}>Sign in with Google</Button>
      </div>
      <Toaster />
    </main>
  );
}

/** Signed in but not marked as owner yet: one-time setup key from the Worker secret. */
export function NotOwner() {
  const user = useOwner((s) => s.user);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <FullScreenMessage icon="key" title="Finish owner setup">
      <p>{user?.email} isn't the platform owner yet. Enter the setup key you saved as OWNER_SETUP_KEY in the Worker.</p>
      <div className="mt-5 space-y-3 text-left">
        <Field label="Setup key" type="password" value={key} onChange={(e) => setKey(e.target.value)} />
        <Button className="w-full" busy={busy} disabled={key.length < 12} onClick={async () => {
          setBusy(true);
          try { await api("/owner/claim", { setupKey: key }); await user?.getIdToken(true); toast("You're the owner now. Delete OWNER_SETUP_KEY from the Worker."); }
          catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
        }}>Confirm owner</Button>
        <button className="w-full py-2 font-semibold text-accent" onClick={() => void logout()}>Use another account</button>
      </div>
      <Toaster />
    </FullScreenMessage>
  );
}
