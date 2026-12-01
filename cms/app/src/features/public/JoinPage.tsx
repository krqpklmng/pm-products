import { useEffect, useState, type ReactNode } from "react";
import { useParams, useSearchParams } from "react-router";
import { addDoc, collection, doc, getDoc, onSnapshot, serverTimestamp } from "firebase/firestore";
import { CUSTOMER_SOURCES, LEVELS, RETENTION_MONTHS, SIGNUP_FORM0, SIGNUP_LEVEL_HELP, SIGNUP_PREFS, signupErrors, signupFields, type JoinSettings, type SignupForm } from "@pm/shared";
import { FullScreenMessage, Icon } from "@pm/ui";
import { db } from "@/firebase/init";

interface Pub { venueName?: string; join?: JoinSettings; bookingPage?: { media?: Record<string, unknown> } }
const DEMO = import.meta.env.MODE === "demo";
const RESET_S = 8, IDLE_MS = 120_000;

/** First-visit sign-up (no sign-in): the player fills in their own account. QR on their phone, or `?tablet` on a venue tablet that clears itself. */
export function JoinPage() {
  const { tenant = "" } = useParams();
  const tablet = useSearchParams()[0].has("tablet");
  const [pub, setPub] = useState<Pub | null | "err" | "none">(null);
  const [logo, setLogo] = useState<string | null>(null);
  const [f, setF] = useState<SignupForm>(SIGNUP_FORM0);
  const [touched, setTouched] = useState(false);
  const [view, setView] = useState<"form" | "privacy" | "done">("form");
  const [saved, setSaved] = useState<SignupForm | null>(null);
  const [sending, setSending] = useState(false), [err, setErr] = useState("");

  useEffect(() => {
    if (DEMO) { setPub({ venueName: "PKL Pickleball", join: { on: true } }); return; }
    return onSnapshot(doc(db, "companies", tenant, "settings", "public"), (s) => setPub(s.exists() ? (s.data() as Pub) : s.metadata.fromCache ? null : "none"), () => setPub("err"));
  }, [tenant]);
  const hasLogo = typeof pub === "object" && !!pub?.bookingPage?.media?.logo;
  useEffect(() => { if (hasLogo && !DEMO) void getDoc(doc(db, "companies", tenant, "bookingMedia", "logo")).then((s) => setLogo((s.data()?.url as string) ?? null), () => {}); }, [tenant, hasLogo]);
  useEffect(() => { document.title = typeof pub === "object" && pub?.venueName ? `Join ${pub.venueName}` : "Join"; }, [pub]);

  function reset() { setF(SIGNUP_FORM0); setTouched(false); setSaved(null); setErr(""); setView("form"); window.scrollTo({ top: 0 }); }
  // tablet: a finished sign-up clears itself, and so does a form left half-filled
  const [left, setLeft] = useState(RESET_S);
  useEffect(() => {
    if (!tablet || view !== "done") return;
    setLeft(RESET_S);
    const t = setInterval(() => setLeft((n) => { if (n <= 1) { clearInterval(t); reset(); return RESET_S; } return n - 1; }), 1000);
    return () => clearInterval(t);
  }, [tablet, view]);
  useEffect(() => {
    if (!tablet || view === "done" || f === SIGNUP_FORM0) return;
    const t = setTimeout(reset, IDLE_MS);
    return () => clearTimeout(t);
  }, [tablet, view, f]);

  if (pub === null) return <FullScreenMessage icon="person_add" title="Loading…" />;
  if (pub === "err") return <FullScreenMessage icon="cloud_off" title="Can't open this page">Check your connection and try again.</FullScreenMessage>;
  if (pub === "none" || !pub.join?.on) return <FullScreenMessage icon="link_off" title="Sign-up page not found">Check the link with the venue staff. They may not be using it yet.</FullScreenMessage>;

  const venue = pub.venueName || "our venue", join = pub.join;
  const errs = touched ? signupErrors(f) : {};
  const set = <K extends keyof SignupForm>(k: K, v: SignupForm[K]) => { setF({ ...f, [k]: v }); setErr(""); };

  async function save() {
    setTouched(true);
    const e = signupErrors(f);
    if (Object.keys(e).length) { requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid=true], [data-err]")?.scrollIntoView({ block: "center" })); return; }
    setSending(true); setErr("");
    try {
      if (!DEMO) await addDoc(collection(db, "companies", tenant, "customers"), {
        ...signupFields(f), ...(f.marketing ? { marketingAt: serverTimestamp() } : {}), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      setSaved(f); setView("done"); window.scrollTo({ top: 0 });
    } catch { setErr("Your details didn't save. Check your connection and try again, or ask our staff."); }
    setSending(false);
  }

  if (view === "privacy") return <Privacy venue={venue} join={join} onBack={() => { setView("form"); requestAnimationFrame(() => document.getElementById("privacy-box")?.scrollIntoView({ block: "center" })); }} />;

  if (view === "done" && saved) {
    const L = LEVELS.find((x) => x[0] === saved.level), pref = SIGNUP_PREFS.find((p) => p[0] === saved.pref);
    return (
      <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-6 py-10 text-center">
        <div className="w-full">
          <div className="mx-auto grid size-20 place-items-center rounded-full bg-accent-soft text-accent"><Icon name="check" size={40} /></div>
          <h1 className="mt-6 text-title font-semibold">You're all set, {saved.nickname.trim() || saved.name.trim().split(/\s+/)[0]}!</h1>
          <p className="mt-2 text-muted">Thanks for joining {venue}. Say your name at the counter and we'll find you.</p>
          <p className="mx-auto mt-5 inline-flex items-center gap-2.5 rounded-full bg-bg px-3.5 py-2 text-[14px] font-medium">
            {L ? <Chip level={L[0]} /> : <Chip level={null} />}{L ? L[0] : "Level not set yet"}{pref ? `, ${pref[1].toLowerCase()}` : ""}
          </p>
          {tablet ? (<>
            <div className="mx-auto mt-10 h-1 w-full overflow-hidden rounded-full bg-fill" aria-hidden><div className="h-full bg-accent transition-[width] duration-1000 ease-linear" style={{ width: `${(left / RESET_S) * 100}%` }} /></div>
            <p className="mt-2 text-[13px] text-muted" role="status">This screen clears for the next player in {left} second{left === 1 ? "" : "s"}.</p>
            <button onClick={reset} className="mt-3 min-h-11 rounded-[var(--radius-field)] bg-accent-soft px-5 font-semibold text-accent">Start a new sign-up</button>
          </>) : <button onClick={reset} className="mt-10 min-h-11 font-semibold text-accent">Sign up another player</button>}
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-dvh max-w-md bg-page pb-10">
      <div className="flex h-32 items-end bg-accent-soft px-5">
        <div className="-mb-8 grid size-[72px] place-items-center overflow-hidden rounded-[20px] border border-line bg-white shadow-[var(--shadow-lift)]">
          {logo ? <img src={logo} alt={venue} className="size-full object-contain" /> : <Icon name="sports_tennis" size={34} className="text-accent" />}
        </div>
      </div>
      <header className="px-5 pt-12">
        <h1 className="text-title font-semibold">Welcome to {venue}</h1>
        <p className="mt-1.5 text-[15px] text-muted">First time here? Tell us a bit about you so we can match you with the right games. Takes about a minute.</p>
      </header>

      <Section title="About you">
        <Input label="Your name" value={f.name} onChange={(v) => set("name", v)} error={errs.name} autoComplete="name" autoCapitalize="words" />
        <Input label="Nickname" optional value={f.nickname} onChange={(v) => set("nickname", v)} placeholder="What should we call you?" />
        <Input label="Mobile" value={f.phone} onChange={(v) => set("phone", v)} error={errs.phone} type="tel" inputMode="tel" autoComplete="tel" placeholder="0917 123 4567" />
        <Input label="Email" value={f.email} onChange={(v) => set("email", v)} error={errs.email} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" placeholder="juan@gmail.com" />
        <p data-err={errs.contact ? true : undefined} className={`-mt-1 text-[13px] ${errs.contact ? "text-danger" : "text-muted"}`} role={errs.contact ? "alert" : undefined}>{errs.contact ?? "Give us at least your mobile or email."}</p>
      </Section>

      <Section title="Pickleball apps" optional>
        <Input label="Reclub username" value={f.reclub} onChange={(v) => set("reclub", v)} placeholder="@username" autoCapitalize="none" hint="If you join our open play on Reclub, this links your games." />
        <Input label="DUPR ID" value={f.dupr} onChange={(v) => set("dupr", v)} autoCapitalize="characters" />
      </Section>

      <Section title="How do you play?" note="Pick the one closest to you. Our staff can adjust it later.">
        <div role="radiogroup" aria-label="How do you play?" className="grid gap-2">
          {[...LEVELS.map((L) => L[0]), null].map((lv) => (
            <Option key={lv ?? "none"} on={f.level === lv} onClick={() => set("level", lv)} lead={<Chip level={lv} />}
              title={lv ?? "Not sure yet"} help={lv ? SIGNUP_LEVEL_HELP[lv]! : "No problem. Our staff will help you find your level."} />
          ))}
        </div>
      </Section>

      <Section title="Who do you like to play with?">
        <div role="radiogroup" aria-label="Who do you like to play with?" className="grid gap-2">
          {SIGNUP_PREFS.map(([k, label, help]) => (
            <Option key={k} on={f.pref === k} onClick={() => set("pref", k)} title={label} help={help} badge={k === "near" ? "Recommended" : undefined}
              lead={<span className={`grid size-[22px] shrink-0 place-items-center rounded-full border-2 ${f.pref === k ? "border-accent" : "border-border"}`}>{f.pref === k ? <span className="size-2.5 rounded-full bg-accent" /> : null}</span>} />
          ))}
        </div>
      </Section>

      <Section title="How did you hear about us?" optional>
        <div role="radiogroup" aria-label="How did you hear about us?" className="flex flex-wrap gap-2">
          {CUSTOMER_SOURCES.map((s) => <button key={s} role="radio" aria-checked={f.source === s} onClick={() => set("source", f.source === s ? null : s)}
            className={`min-h-10 rounded-full px-3.5 text-[14px] ${f.source === s ? "bg-ink text-white" : "bg-fill"}`}>{s}</button>)}
        </div>
      </Section>

      <div id="privacy-box" className="mx-5 mt-7 space-y-3.5 rounded-[var(--radius-card)] bg-bg p-4">
        <div className="flex gap-2.5">
          <Icon name="shield" size={20} className="mt-px shrink-0 text-muted" />
          <p className="text-[13px] leading-relaxed text-[#4b5563]">
            {venue} collects these details to set up your player account, match your games, and handle your bookings and payments, as allowed by the Data Privacy Act of 2012 (RA 10173).
            We keep them secure and never sell them. You can access, correct or ask us to delete them anytime. <button className="font-medium text-accent underline-offset-2 hover:underline" onClick={() => setView("privacy")}>Read our privacy notice</button>
          </p>
        </div>
        <label className="flex min-h-11 cursor-pointer items-start gap-3">
          <input type="checkbox" checked={f.marketing} onChange={(e) => set("marketing", e.target.checked)} className="mt-0.5 size-6 shrink-0 accent-[var(--color-accent)]" />
          <span className="text-[14px] leading-snug">Email me occasional news, events and promos from {venue}. <span className="text-muted">Unsubscribe anytime.</span></span>
        </label>
      </div>

      <div className="space-y-2.5 px-5 pt-6">
        {err ? <p role="alert" className="text-[14px] text-danger">{err}</p> : null}
        <button onClick={() => void save()} disabled={sending} className="inline-flex min-h-[54px] w-full items-center justify-center gap-2 rounded-[var(--radius-btn)] bg-accent text-[17px] font-semibold text-white shadow-[var(--shadow-accent)] active:scale-[.99] disabled:opacity-60">
          {sending ? <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden /> : null}Save my details
        </button>
        <p className="text-center text-[13px] text-muted">By saving, you confirm you've read our <button className="text-accent" onClick={() => setView("privacy")}>privacy notice</button>. Marketing emails are only sent if you ticked the box.</p>
        <p className="text-center text-[12px] text-muted/80">Powered by PickleManage</p>
      </div>
    </main>
  );
}

function Section({ title, optional, note, children }: { title: string; optional?: boolean; note?: string; children: ReactNode }) {
  return (
    <section className="space-y-3 px-5 pt-7">
      <div><h2 className="text-[17px] font-semibold">{title}{optional ? <span className="ml-1.5 text-[14px] font-normal text-muted">(optional)</span> : null}</h2>
        {note ? <p className="mt-0.5 text-[14px] text-muted">{note}</p> : null}</div>
      {children}
    </section>
  );
}

function Input({ label, optional, value, onChange, error, hint, ...p }: { label: string; optional?: boolean; value: string; onChange: (v: string) => void; error?: string; hint?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const id = `j-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[14px] font-medium text-[#374151]">{label}{optional ? <span className="font-normal text-muted"> (optional)</span> : null}</label>
      <input id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error || undefined} aria-describedby={error || hint ? `${id}-d` : undefined} {...p}
        className="h-12 w-full rounded-[var(--radius-field)] bg-fill px-3.5 text-[16px] outline-none ring-accent placeholder:text-muted/70 focus:ring-2 aria-invalid:ring-2 aria-invalid:ring-danger" />
      {error ? <p id={`${id}-d`} className="mt-1.5 text-[13px] text-danger">{error}</p> : hint ? <p id={`${id}-d`} className="mt-1.5 text-[13px] text-muted">{hint}</p> : null}
    </div>
  );
}

function Option({ on, onClick, lead, title, help, badge }: { on: boolean; onClick: () => void; lead: ReactNode; title: string; help: string; badge?: string }) {
  return (
    <button role="radio" aria-checked={on} onClick={onClick}
      className={`flex min-h-[60px] w-full items-center gap-3 rounded-[14px] border px-3.5 py-2.5 text-left transition ${on ? "border-accent bg-accent-soft ring-1 ring-accent" : "border-[rgb(17_24_39/0.1)] bg-white"}`}>
      {lead}
      <span className="min-w-0"><span className="block text-[15px] font-semibold">{title}{badge ? <span className="ml-1.5 text-[12px] font-semibold text-accent">{badge}</span> : null}</span>
        <span className="block text-[13px] leading-snug text-muted">{help}</span></span>
    </button>
  );
}

function Chip({ level }: { level: string | null }) {
  const L = LEVELS.find((x) => x[0] === level);
  if (!L) return <span className="grid size-9 shrink-0 place-items-center rounded-full bg-fill text-[13px] font-bold text-muted" aria-hidden>?</span>;
  return <span className="grid size-9 shrink-0 place-items-center rounded-full border text-[12px] font-bold" aria-hidden style={{ background: L[3], color: L[4], borderColor: L[3] === "#ffffff" ? "#d1d5db" : "transparent" }}>{L[1]}</span>;
}

/** The full notice (RA 10173 §16(b): what, why, basis, recipients, who we are, how long, rights). */
function Privacy({ venue, join, onBack }: { venue: string; join: JoinSettings; onBack: () => void }) {
  const dpo = [join.dpoName, join.dpoEmail, join.dpoPhone].filter(Boolean).join(", ");
  const contact = join.dpoEmail ? <a className="text-accent" href={`mailto:${join.dpoEmail}`}>{join.dpoEmail}</a> : join.dpoPhone ? <a className="text-accent" href={`tel:${join.dpoPhone.replace(/[^0-9+]/g, "")}`}>{join.dpoPhone}</a> : "our staff at the counter";
  const S = ({ t, children }: { t: string; children: ReactNode }) => <section className="space-y-1.5 border-t border-border py-4"><h2 className="font-semibold">{t}</h2><div className="space-y-1.5 text-[14px] leading-relaxed text-[#374151]">{children}</div></section>;
  const L = ({ items }: { items: string[] }) => <ul className="list-disc space-y-1 pl-5">{items.map((x) => <li key={x}>{x}</li>)}</ul>;
  return (
    <main className="mx-auto min-h-dvh max-w-md bg-page">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white/95 px-3 py-2 backdrop-blur">
        <button onClick={onBack} className="inline-flex min-h-11 items-center gap-0.5 px-2 font-medium text-accent"><Icon name="chevron_left" />Back</button>
        <h1 className="font-semibold">Privacy notice</h1><span className="w-16" />
      </div>
      <div className="px-5 pb-10 pt-5">
        <p className="pb-4 text-[15px] leading-relaxed">{venue} respects your privacy and follows the Data Privacy Act of 2012 (Republic Act No. 10173), its rules, and the issuances of the National Privacy Commission. This notice explains what we collect, why, and your rights.</p>
        <S t="Who we are"><p>{[venue, join.address].filter(Boolean).join(", ")}.{dpo ? ` Data Protection Officer: ${dpo}.` : " For privacy questions, talk to our staff at the counter."}</p></S>
        <S t="What we collect"><L items={["From this form: name, nickname, mobile, email, Reclub username, DUPR ID, play level, who you like to play with, and how you heard about us.", "When you visit: check-ins, open play games, court bookings, coaching sessions, orders, payments and account balance."]} /></S>
        <S t="Why we use it"><L items={["To set up your player account and recognize you at the counter.", "To match you with players at a fitting level during open play.", "To handle your bookings, orders, payments and balance.", "To contact you about your bookings, games and account.", "Only if you tick the box: to email you news, events and promos. You can unsubscribe anytime."]} /></S>
        <S t="Our basis for using it"><p>We use your details to provide the services you ask for. We send marketing emails only with your consent, which you can withdraw anytime without affecting your games or bookings.</p></S>
        <S t="How we keep it safe"><p>Your details are kept in PickleManage, the system we use to run the venue, on secured cloud servers that may be located outside the Philippines. Only authorized staff can see them, and every change is logged.</p></S>
        <S t="Who we share it with"><p>We never sell your details. We share them only with our system provider, who processes them for us under a data processing agreement, and with authorities when the law requires it.</p></S>
        <S t="How long we keep it"><p>While your account is active and for {RETENTION_MONTHS} months after your last visit. Payment records are kept as long as tax laws require. After that, we delete or anonymize them.</p></S>
        <S t="Your rights"><p>Under RA 10173 you have the right to:</p>
          <L items={["Be informed about how your data is used", "Access your data and ask how it was used", "Object to its use, including marketing", "Correct wrong or outdated details", "Have it erased or blocked", "Get a copy in a common format", "Claim damages for misuse"]} />
          <p>You can also file a complaint with the National Privacy Commission at <a className="text-accent" href="https://privacy.gov.ph" target="_blank" rel="noreferrer">privacy.gov.ph</a>. To use any of these, contact {contact}.</p></S>
        <S t="Changes to this notice"><p>We post any change on this page.{join.updatedOn ? ` Last updated: ${new Date(`${join.updatedOn}T00:00`).toLocaleDateString("en-PH", { month: "long", day: "numeric", year: "numeric" })}.` : ""}</p></S>
      </div>
    </main>
  );
}
