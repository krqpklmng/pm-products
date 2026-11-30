import { useEffect, useState } from "react";
import { bookingPalette, courtCount, HEX_COLOR, PRESETS, type BookingMediaId, type BookingPage } from "@pm/shared";
import { Button, Card, Field, Icon, toast } from "@pm/ui";
import { getDoc } from "firebase/firestore";
import { useBK } from "@/data/bookings";
import { saveBookingPage } from "@/data/bookingPage";
import { ref, useLive } from "@/data/live";
import { shrinkImage } from "@/lib/shrinkImage";
import { useSession } from "@/stores/session";
import { BookLook } from "@/features/public/BookLook";
import { CourtMap } from "@/features/public/CourtMap";
import { SectionTitle } from "./AdminPage";

const IMAGES: [BookingMediaId, string, string][] = [["logo", "Logo", "Replaces the venue name."], ["hero", "Hero image", "Replaces the court map."], ["bg", "Background photo", "Tinted with your theme."]];
const LABELS = ["Yours", "Free", "Taken", "Free"], STATES = ["yours", "free", "taken", "free"] as const;

/** Colors, images and text of the public booking page. Saved apart from the other settings. */
export function BookingPageSettings({ readOnly }: { readOnly: boolean }) {
  const saved = useBK((s) => s.pub.bookingPage) as BookingPage | undefined;
  const settings = useLive((s) => s.settings), tenant = useLive((s) => s.tenant);
  const limit = useSession((s) => s.claims?.lim?.courts) || 0;
  const [edit, setEdit] = useState<BookingPage | null>(null); // null = not edited
  const [images, setImages] = useState<Partial<Record<BookingMediaId, string | null>>>({}); // chosen or removed, not saved yet
  const [stored, setStored] = useState<Partial<Record<BookingMediaId, string>>>({});
  const [busy, setBusy] = useState(false);
  const p: BookingPage = edit ?? saved ?? { theme: "ocean" };
  const set = (x: Partial<BookingPage>) => setEdit({ ...p, ...x });
  const mediaKey = JSON.stringify(saved?.media ?? {}), demo = useBK((s) => s.demo);
  useEffect(() => {
    if (demo || !tenant) return;
    let on = true;
    void Promise.all((Object.keys(JSON.parse(mediaKey)) as BookingMediaId[]).map((id) => getDoc(ref(tenant, "bookingMedia", id)).then((s) => [id, s.data()?.url as string | undefined], () => [id, undefined])))
      .then((L) => { if (on) setStored(Object.fromEntries(L.filter((x) => x[1]))); });
    return () => { on = false; };
  }, [tenant, mediaKey, demo]);
  const media: Partial<Record<BookingMediaId, string>> = {};
  IMAGES.forEach(([id]) => { const u = images[id] === undefined ? stored[id] : images[id]; if (u) media[id] = u; });
  const n = courtCount(settings, limit), venue = settings.venueName || "Your venue";
  const color = HEX_COLOR.test(p.color ?? "") ? p.color! : "#7a2ea8";
  // saving before the published settings arrive would drop the images already saved
  const loaded = useBK((s) => !!s.demo || s.pub !== useBK.getInitialState().pub);
  const dirty = loaded && (!!edit || Object.keys(images).length > 0);

  async function choose(id: BookingMediaId, f?: File) {
    if (!f) return;
    try { const url = await shrinkImage(f, id); setImages((s) => ({ ...s, [id]: url })); } catch (e) { toast((e as Error).message, "error"); }
  }
  async function save() {
    const m = { ...saved?.media }, headline = p.headline?.trim(), phone = p.phone?.trim();
    (Object.entries(images) as [BookingMediaId, string | null][]).forEach(([id, u]) => { if (u) m[id] = Date.now(); else delete m[id]; });
    setBusy(true);
    try {
      await saveBookingPage({ theme: p.theme, ...(p.theme === "custom" ? { color } : {}), ...(headline ? { headline } : {}), ...(phone ? { phone } : {}), media: m }, images);
      setStored(media); setImages({}); setEdit(null);
      toast("Booking page saved");
    } catch (e) { toast(`Booking page didn't save: ${(e as Error).message}`, "error"); } finally { setBusy(false); }
  }

  return (
    <section>
      <SectionTitle action={<a href={`/${tenant ?? ""}/book`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold text-accent">Open booking page</a>}>Booking page</SectionTitle>
      <Card className="grid gap-6 p-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <div>
            <p className="mb-2 text-sm font-medium text-muted">Color theme</p>
            <div role="group" aria-label="Color theme" className="grid grid-cols-3 gap-2">
              {(Object.keys(PRESETS) as (keyof typeof PRESETS)[]).map((k) => { const [a, b, c, , cta] = PRESETS[k], on = p.theme === k;
                return <button key={k} aria-pressed={on} disabled={readOnly} onClick={() => set({ theme: k })} className={`min-h-11 rounded-[var(--radius-field)] border-2 p-1 text-[13px] ${on ? "border-accent font-semibold" : "border-border"}`}>
                  <span className="mb-1 flex h-10 items-end justify-end rounded-lg p-1.5" style={{ background: `linear-gradient(135deg, ${a}, ${b} 58%, ${c})` }}><i className="h-2 w-5 rounded-sm" style={{ background: cta }} /></span>{k[0]!.toUpperCase() + k.slice(1)}</button>; })}
            </div>
            <label className={`mt-2 flex min-h-11 items-center gap-3 rounded-[var(--radius-field)] border-2 px-2 py-1 text-sm ${p.theme === "custom" ? "border-accent font-semibold" : "border-border"}`}>
              <input type="color" value={color} disabled={readOnly} onChange={(e) => set({ theme: "custom", color: e.target.value })} className="h-9 w-12" />Your brand color
            </label>
            <p className="mt-1.5 text-[13px] text-muted">Shades are adjusted so text stays readable.</p>
          </div>
          <div className="divide-y divide-border">
            {IMAGES.map(([id, name, hint]) => (
              <div key={id} className="flex items-center gap-4 py-2">
                {media[id] ? <img src={media[id]} alt="" className="h-12 w-16 rounded-lg object-contain" style={{ background: bookingPalette(p).mid }} /> : null}
                <div className="min-w-0 flex-1"><p className="font-medium">{name}</p><p className="text-[13px] text-muted">{hint}</p></div>
                {readOnly ? null : <>
                  {media[id] ? <button aria-label={`Remove ${name.toLowerCase()}`} title="Remove" onClick={() => setImages({ ...images, [id]: null })} className="grid size-11 place-items-center rounded-full text-muted hover:bg-fill"><Icon name="delete" /></button> : null}
                  <label className="inline-flex min-h-11 cursor-pointer items-center rounded-[var(--radius-btn)] bg-accent-soft px-4 font-semibold text-accent focus-within:outline-2 focus-within:outline-accent">{media[id] ? "Replace" : "Upload"}
                    <input type="file" accept="image/*" aria-label={`Upload ${name.toLowerCase()}`} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void choose(id, f); }} /></label>
                </>}
              </div>
            ))}
          </div>
          <Field label="Headline" value={p.headline ?? ""} maxLength={48} disabled={readOnly} placeholder={`Pick your court at ${venue}`} onChange={(e) => set({ headline: e.target.value })} />
          <Field label="Contact number" inputMode="tel" value={p.phone ?? ""} maxLength={20} disabled={readOnly} placeholder="0917 123 4567" onChange={(e) => set({ phone: e.target.value })} />
        </div>
        <div className="min-w-0">
          <p className="mb-2 text-sm font-medium text-muted">Preview</p>
          <div className="overflow-hidden rounded-[var(--radius-card)]" inert>
            <BookLook preview page={p} venue={venue} media={media} live="Today, 9 AM to 11 AM" map={<CourtMap n={n} states={Array.from({ length: n }, (_, i) => ({ court: i + 1, state: STATES[i % 4]!, label: LABELS[i % 4]! }))} />}>
              <h2>Choose a time</h2>
              <div className="bk-end"><p>Court 1, 9 AM–11 AM</p><button className="bk-cta" tabIndex={-1}>Enter details</button></div>
            </BookLook>
          </div>
        </div>
        {readOnly ? null : <div className="flex justify-end lg:col-span-2"><Button busy={busy} disabled={!dirty} onClick={() => void save()}>Save booking page</Button></div>}
      </Card>
    </section>
  );
}
