import { serverTimestamp, writeBatch } from "firebase/firestore";
import type { BookingMediaId, BookingPage, JoinSettings } from "@pm/shared";
import { db } from "@/firebase/init";
import { useBK } from "./bookings";
import { ref, useLive } from "./live";
import { audit } from "./writes";

/** Saves the booking page's look. An image string is stored, null removes it, missing keeps it. Images have their own documents so staff devices never download them. */
export async function saveBookingPage(p: BookingPage, images: Partial<Record<BookingMediaId, string | null>>) {
  if (useBK.getState().demo) { useBK.setState((s) => ({ pub: { ...s.pub, bookingPage: p } })); return; }
  const t = useLive.getState().tenant!, b = writeBatch(db);
  (Object.entries(images) as [BookingMediaId, string | null][]).forEach(([id, url]) => { const r = ref(t, "bookingMedia", id); if (url) b.set(r, { url, at: serverTimestamp() }); else b.delete(r); });
  // mergeFields replaces the whole map, so removed keys really go
  b.set(ref(t, "settings", "public"), { bookingPage: p }, { mergeFields: ["bookingPage"] });
  audit(b, "booking page changed", null, "booking", "settings", "public");
  await b.commit();
}

/** Saves the sign-up page settings (settings/public.join, read by /{tenant}/join). */
export async function saveJoinPage(j: JoinSettings) {
  if (useBK.getState().demo) { useBK.setState((s) => ({ pub: { ...s.pub, join: j } })); return; }
  const b = writeBatch(db);
  b.set(ref(useLive.getState().tenant!, "settings", "public"), { join: j }, { mergeFields: ["join"] });
  audit(b, `sign-up page ${j.on ? "on" : "off"}, privacy details saved`, null, "customer", "settings", "public");
  await b.commit();
}
