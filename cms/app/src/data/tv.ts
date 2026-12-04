import { useEffect, useState } from "react";
import { onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { DEFAULT_TV, type TvSettings } from "@pm/shared";
import { ref } from "./live";

const DEMO = import.meta.env.MODE === "demo";
let demo: TvSettings = DEFAULT_TV;

/** TV look from the public companies/{t}/public/tv document. Null until loaded; defaults if it can't be read. */
export function useTvSettings(tenant?: string | null): TvSettings | null {
  const [tv, setTv] = useState<TvSettings | null>(null);
  useEffect(() => {
    if (DEMO) { setTv(demo); return; }
    if (!tenant) return;
    return onSnapshot(ref(tenant, "public", "tv"), (s) => setTv({ ...DEFAULT_TV, ...(s.data() as Partial<TvSettings> | undefined) }), () => setTv(DEFAULT_TV));
  }, [tenant]);
  return tv;
}
export async function saveTvSettings(tenant: string, tv: TvSettings) {
  if (DEMO) { demo = tv; return; }
  await setDoc(ref(tenant, "public", "tv"), { theme: tv.theme, layout: tv.layout, showNext: tv.showNext, showWait: tv.showWait, logo: tv.logo, callPopup: tv.callPopup, updatedAt: serverTimestamp() });
}
/** Shrinks a logo so it fits in the settings document. */
export async function readLogo(file: File): Promise<string> {
  const img = await createImageBitmap(file).catch(() => { throw new Error("That file isn't an image we can use. Try a PNG or JPG."); });
  const s = Math.min(1, 320 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(img.width * s)), height: Math.max(1, Math.round(img.height * s)) });
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  const u = c.toDataURL("image/webp", 0.9);
  if (u.length > 700_000) throw new Error("This logo is too large. Try a smaller image.");
  return u;
}
