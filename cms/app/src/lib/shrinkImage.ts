import type { BookingMediaId } from "@pm/shared";

const MAX: Record<BookingMediaId, number> = { logo: 360, hero: 1200, bg: 1600 };
const MAX_URL = 700_000; // firestore.rules allows the same

export function fitSize(w: number, h: number, max: number): [number, number] {
  const s = Math.min(1, max / Math.max(w, h));
  return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))];
}
export function checkUrl(url: string): string {
  if (url.length > MAX_URL) throw new Error("That image is too large. Choose a smaller one.");
  return url;
}
/** Shrinks a chosen picture to a data URL small enough for one document. Logos stay PNG so they can be see-through. */
export async function shrinkImage(f: File, id: BookingMediaId): Promise<string> {
  let img: ImageBitmap;
  try { img = await createImageBitmap(f); } catch { throw new Error("That file isn't an image we can read."); }
  const [w, h] = fitSize(img.width, img.height, MAX[id]);
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), x = c.getContext("2d")!;
  if (id !== "logo") { x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); }
  x.drawImage(img, 0, 0, w, h);
  img.close();
  if (id === "logo") return checkUrl(c.toDataURL("image/png"));
  const url = c.toDataURL("image/jpeg", 0.82);
  return url.length <= MAX_URL ? url : checkUrl(c.toDataURL("image/jpeg", 0.6));
}
