import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import { signInWithEmailAndPassword } from "firebase/auth";
import { recordFail, type LoginFails } from "@pm/shared";
import { auth } from "@/firebase/init";
import { googleError, signInGoogle } from "@/lib/googleAuth";
import { normalizeVenue, toStaffEmail } from "@/lib/staffEmail";
import "./login.css";

const LAST_VENUE = "pm.lastVenue";
const FAILS = "pm.loginFails";
const NO_FAILS: LoginFails = { fails: 0, until: 0 };

function loadFails(): LoginFails {
  try { return { ...NO_FAILS, ...JSON.parse(localStorage.getItem(FAILS) ?? "{}") }; } catch { return NO_FAILS; }
}

function isWrongLogin(e: unknown): boolean {
  const code = (e as { code?: string }).code ?? "";
  return code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("user-not-found") || code.includes("invalid-email");
}

function mmss(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function friendly(e: unknown): string {
  const code = (e as { code?: string }).code ?? "";
  if (isWrongLogin(e)) return "Venue code, username or password is incorrect.";
  if (code.includes("too-many-requests")) return "Too many attempts. Wait a minute, then try again.";
  if (code.includes("network")) return "No internet connection. Connect and try again.";
  return e instanceof Error ? e.message : "Sign-in failed. Try again.";
}

/* Top-down court drawn behind the brand panel (replaces ATMOS's orbit rings). */
function CourtLines() {
  return (
    <svg className="lg-court" viewBox="0 0 800 800" fill="none" aria-hidden="true">
      <g stroke="#6CC144" strokeOpacity=".18" strokeWidth="3">
        <rect x="250" y="60" width="300" height="680" rx="6" />
        <path d="M250 310H550M250 490H550M400 60V310M400 490V740" />
      </g>
      <line x1="215" y1="400" x2="585" y2="400" stroke="#6CC144" strokeOpacity=".32" strokeWidth="6" strokeLinecap="round" />
      <circle cx="470" cy="250" r="12" fill="#6CC144" fillOpacity=".54" />
    </svg>
  );
}

function EyeIcon({ off }: { off: boolean }) {
  return off ? (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 3l18 18" />
      <path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a9.8 9.8 0 0 0 5.4-1.6" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  ) : (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.3l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.2 5.6c4.3-4 6.8-9.9 6.8-17.1z" />
      <path fill="#FBBC05" d="M10.5 28.6A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.1.8-4.6l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.7l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.2-5.6c-2 1.4-4.6 2.2-8.7 2.2-6.3 0-11.6-4.1-13.5-9.9l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}

export function LoginPage() {
  const params = useParams();
  const nav = useNavigate();
  const fixedVenue = params.tenant ? normalizeVenue(params.tenant) : "";
  const [venue, setVenue] = useState(fixedVenue || (() => { try { return localStorage.getItem(LAST_VENUE) ?? ""; } catch { return ""; } })());
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [gBusy, setGBusy] = useState(false);
  const [fails, setFails] = useState(loadFails);
  const [now, setNow] = useState(Date.now);
  const lockLeft = Math.max(0, fails.until - now);

  useEffect(() => {
    if (!fails.until) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [fails.until]);

  function saveFails(next: LoginFails) {
    setFails(next);
    try { localStorage.setItem(FAILS, JSON.stringify(next)); } catch { /* private mode */ }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (fails.until > Date.now()) return;
    setError("");
    setBusy(true);
    try {
      const email = toStaffEmail(venue, username);
      await signInWithEmailAndPassword(auth, email, password);
      try { localStorage.setItem(LAST_VENUE, normalizeVenue(venue)); localStorage.removeItem(FAILS); } catch { /* private mode */ }
      nav("/", { replace: true });
    } catch (err) {
      if (isWrongLogin(err)) { const t = Date.now(); setNow(t); saveFails(recordFail(fails, t)); }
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
    <main className="lg">
      <section className="lg-brand">
        <CourtLines />
        <div className="lg-mark">
          <img src="/cms-mark.svg" alt="" />
          <span>CMS</span>
        </div>
        <div className="lg-hero">
          <h1>Every court.<br /><span className="lg-hide-sm">Every peso.<br /></span>One screen.</h1>
          <div className="lg-eyebrow">Court Management System</div>
          <p>Track sales, book courts, run open play, close shifts and keep the books for your venue — all from one place.</p>
          <div className="lg-live" aria-hidden="true">
            <div className="lg-live-head"><span>Today at the venue</span><b>Synced</b></div>
            <div className="lg-tiles">
              <div className="lg-tile"><small>Court 1</small><strong className="lg-on">Booked</strong></div>
              <div className="lg-tile"><small>Court 2</small><strong className="lg-on">Open play</strong></div>
              <div className="lg-tile"><small>Court 3</small><strong className="lg-next">Next at 7:00</strong></div>
              <div className="lg-tile"><small>Shift</small><strong className="lg-idle">Open</strong></div>
            </div>
          </div>
        </div>
        <footer className="lg-foot">
          <span>© 2026 PickleManage. All rights reserved.</span>
          <span>Sales tracking · Bookings · Open play · Memberships · Reports</span>
        </footer>
      </section>

      <section className="lg-panel">
        <div className="lg-form">
          <div className="lg-head">
            <h2>Sign in to CMS</h2>
            <p className="lg-sub">Use the venue code and login your admin gave you.</p>
          </div>

          {lockLeft ? (
            <div role="alert" className="lg-alert">Too many wrong tries. Try again in {mmss(lockLeft)}.</div>
          ) : error ? <div role="alert" className="lg-alert">{error}</div> : null}

          <form onSubmit={submit} className="lg-fields" noValidate>
            <div className="lg-field">
              <label htmlFor="venue">Venue code</label>
              <input
                id="venue"
                className="lg-input lg-venue"
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                readOnly={!!fixedVenue}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="e.g. citypickle"
              />
            </div>
            <div className="lg-field">
              <label htmlFor="username">Username</label>
              <input id="username" className="lg-input" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} required />
            </div>
            <div className="lg-field">
              <label htmlFor="password">Password</label>
              <div className="lg-pw">
                <input id="password" className="lg-input" type={showPw ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
                <button type="button" className="lg-eye" aria-label={showPw ? "Hide password" : "Show password"} aria-pressed={showPw} onClick={() => setShowPw((v) => !v)}>
                  <EyeIcon off={showPw} />
                </button>
              </div>
            </div>

            <button type="submit" className="lg-btn lg-btn-main" disabled={busy || gBusy || lockLeft > 0}>
              {busy ? <span className="lg-spin" aria-hidden="true" /> : null}
              <span>{busy ? "Signing in…" : "Sign in"}</span>
            </button>
            <div className="lg-or">or</div>
            <button type="button" className="lg-btn lg-btn-google" disabled={busy || gBusy} onClick={() => void google()}>
              <GoogleIcon />
              <span>{gBusy ? "Opening Google…" : "Continue with Google"}</span>
            </button>
          </form>

          {fixedVenue ? null : <p className="lg-hint">Your venue code is the short name of your venue in the link your admin shared.</p>}
          <p className="lg-help">Forgot your password? <strong>Ask your admin.</strong></p>

          <div className="lg-by"><img src="/pm-icon.svg" alt="" /><span>A <strong>PickleManage</strong> product</span></div>
        </div>
      </section>
    </main>
  );
}
