import { useState, type FormEvent } from "react";
import { sendPasswordResetEmail, signInWithEmailAndPassword } from "firebase/auth";
import { Button, Field } from "@pm/ui";
import { auth } from "@/firebase/init";
import { googleError, signInGoogle } from "@/lib/googleAuth";

function friendly(code: string): string {
  if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(code)) return "Email or password is incorrect.";
  if (code.includes("user-disabled")) return "This coach login is turned off. Ask the venue.";
  if (code.includes("too-many-requests")) return "Too many attempts. Wait a minute, then try again.";
  if (code.includes("network")) return "No internet connection. Connect and try again.";
  return "Sign-in failed. Try again.";
}

/** Coach sign-in: the email the venue invited, plus password or Google. */
export function CoachLogin({ tenant }: { tenant: string }) {
  const [email, setEmail] = useState(""), [password, setPassword] = useState("");
  const [err, setErr] = useState(""), [note, setNote] = useState(""), [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(""); setNote(""); setBusy(true);
    try { await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password); } catch (x) { setErr(friendly((x as { code?: string }).code ?? "")); }
    setBusy(false);
  }
  async function forgot() {
    setErr(""); setNote("");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr("Enter your email first, then tap Forgot password.");
    try { await sendPasswordResetEmail(auth, email.trim().toLowerCase(), { url: `${location.origin}/${tenant}/coach` }); setNote(`If ${email.trim()} has a coach login, a link to set a new password is on its way.`); }
    catch (x) { setErr(friendly((x as { code?: string }).code ?? "")); }
  }
  async function google() {
    setErr(""); setBusy(true);
    try { await signInGoogle(); } catch (x) { const m = googleError(x); setErr(m.includes("isn't linked") ? "This Google account isn't linked to a coach login. Sign in with your email and password first." : m); }
    setBusy(false);
  }
  return (
    <main className="grid min-h-dvh place-items-center bg-page px-5 py-10">
      <form onSubmit={submit} className="w-full max-w-[380px]" noValidate>
        <img src="/icon.svg" alt="" className="mb-6 size-12" />
        <h1 className="text-[length:var(--text-title)] font-semibold tracking-[-0.02em]">Sign in as a coach</h1>
        <p className="mt-1.5 text-muted">Use the email the venue invited. Venue <b className="text-ink">{tenant}</b>.</p>
        <div className="mt-8 space-y-4">
          <Field label="Email" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Field label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {err ? <p role="alert" className="mt-4 text-sm text-danger">{err}</p> : null}
        {note ? <p role="status" className="mt-4 text-sm text-accent">{note}</p> : null}
        <Button type="submit" busy={busy} disabled={!email || !password} className="mt-6 w-full">Sign in</Button>
        <Button type="button" variant="tinted" disabled={busy} onClick={() => void google()} className="mt-3 w-full">Continue with Google</Button>
        <button type="button" onClick={() => void forgot()} className="mt-4 min-h-11 w-full text-center text-[15px] font-medium text-accent">Forgot password?</button>
      </form>
    </main>
  );
}
