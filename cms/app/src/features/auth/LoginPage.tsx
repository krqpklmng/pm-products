import { useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "@/firebase/init";
import { googleError, signInGoogle } from "@/lib/googleAuth";
import { normalizeVenue, toStaffEmail } from "@/lib/staffEmail";
import { Button } from "@pm/ui";
import { Field } from "@pm/ui";

const LAST_VENUE = "pm.lastVenue";

function friendly(e: unknown): string {
  const code = (e as { code?: string }).code ?? "";
  if (code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("user-not-found"))
    return "Venue code, username or password is incorrect.";
  if (code.includes("too-many-requests")) return "Too many attempts. Wait a minute, then try again.";
  if (code.includes("network")) return "No internet connection. Connect and try again.";
  return e instanceof Error ? e.message : "Sign-in failed. Try again.";
}

export function LoginPage() {
  const params = useParams();
  const nav = useNavigate();
  const fixedVenue = params.tenant ? normalizeVenue(params.tenant) : "";
  const [venue, setVenue] = useState(fixedVenue || (() => { try { return localStorage.getItem(LAST_VENUE) ?? ""; } catch { return ""; } })());
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [gBusy, setGBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const email = toStaffEmail(venue, username);
      await signInWithEmailAndPassword(auth, email, password);
      try { localStorage.setItem(LAST_VENUE, normalizeVenue(venue)); } catch { /* private mode */ }
      nav("/", { replace: true });
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    setError("");
    setGBusy(true);
    try { await signInGoogle(); nav("/", { replace: true }); } catch (err) { setError(googleError(err)); } finally { setGBusy(false); }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-page px-5 py-10">
      <form onSubmit={submit} className="w-full max-w-[380px]" noValidate>
        <img src="/icon.svg" alt="" className="mb-6 size-12" />
        <h1 className="text-[length:var(--text-title)] font-semibold tracking-[-0.02em]">Sign in to PickleManage</h1>
        <p className="mt-1.5 text-muted">Use the venue code and login your admin gave you.</p>

        <div className="mt-8">
          <label htmlFor="venue" className="mb-1.5 block text-sm font-medium text-muted">Venue code</label>
          <input
            id="venue"
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            readOnly={!!fixedVenue}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="e.g. pkl"
            className="h-16 w-full rounded-[var(--radius-btn)] bg-fill px-4 text-[28px] font-semibold tracking-tight text-ink outline-none ring-accent placeholder:text-[20px] placeholder:font-normal placeholder:text-muted/60 read-only:bg-accent-soft read-only:text-accent focus:ring-2"
          />
        </div>

        <div className="mt-4 space-y-4">
          <Field label="Username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" required />
          <Field label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </div>

        {error ? <p role="alert" className="mt-4 text-sm text-danger">{error}</p> : null}

        <Button type="submit" busy={busy} disabled={gBusy} className="mt-6 w-full">Sign in</Button>
        <Button type="button" variant="tinted" busy={gBusy} disabled={busy} onClick={() => void google()} className="mt-3 w-full">Continue with Google</Button>
        {fixedVenue ? null : <p className="mt-4 text-center text-[13px] text-muted">Your venue code is the short name of your venue in the link your admin shared.</p>}
      </form>
    </main>
  );
}
