import {
  EmailAuthProvider, getAdditionalUserInfo, GoogleAuthProvider, linkWithPopup, reauthenticateWithCredential, signInWithPopup, signOut, unlink, type User,
} from "firebase/auth";
import { auth } from "@/firebase/init";

export const NOT_LINKED = "pm/google-not-linked";

/** Shared devices: always ask which Google account. */
function provider() {
  const p = new GoogleAuthProvider();
  p.setCustomParameters({ prompt: "select_account" });
  return p;
}
const has = (u: User, id: string) => u.providerData.some((p) => p.providerId === id);
export const googleOf = (u: User | null) => u?.providerData?.find((p) => p.providerId === "google.com") ?? null;

/** Signs in with a Google account already linked to a staff login. Any other Google account is turned away. */
export async function signInGoogle(): Promise<void> {
  const res = await signInWithPopup(auth, provider());
  if (has(res.user, "password")) return;
  // Not linked: Firebase just made an empty account. Remove it, or this Google account could never be linked later.
  if (getAdditionalUserInfo(res)?.isNewUser) await res.user.delete().catch(() => {});
  await signOut(auth);
  throw Object.assign(new Error(NOT_LINKED), { code: NOT_LINKED });
}

/** Password check before linking, so nobody can add their Google account on a device someone left signed in. */
export async function confirmPassword(user: User, password: string): Promise<void> {
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email ?? "", password));
}
export const linkGoogle = (user: User) => linkWithPopup(user, provider());
/** Never removes the last way to sign in. */
export async function unlinkGoogle(user: User): Promise<void> {
  if (!has(user, "password")) throw new Error("This login has no password, so Google can't be removed.");
  await unlink(user, "google.com");
}

/** Message for a failed Google step; "" when the person just closed the popup. */
export function googleError(e: unknown): string {
  const code = (e as { code?: string }).code ?? "";
  if (code === NOT_LINKED) return "This Google account isn't linked to a staff login. Sign in with your password, then link it from the menu.";
  if (code.includes("popup-closed") || code.includes("cancelled-popup")) return "";
  if (code.includes("popup-blocked")) return "Your browser blocked the Google window. Allow pop-ups for this site, then try again.";
  if (code.includes("already-in-use") || code.includes("provider-already-linked")) return "That Google account is already linked to a login.";
  if (code.includes("operation-not-allowed") || code.includes("unauthorized-domain")) return "Google sign-in isn't turned on for this app yet. Contact PickleManage.";
  if (code.includes("user-disabled")) return "This login is turned off. Ask your admin.";
  if (code.includes("invalid-credential") || code.includes("wrong-password")) return "That password is incorrect.";
  if (code.includes("too-many-requests")) return "Too many attempts. Wait a minute, then try again.";
  if (code.includes("requires-recent-login")) return "Enter your password again, then retry.";
  if (code.includes("network")) return "No internet connection. Connect and try again.";
  return e instanceof Error ? e.message : "Google sign-in failed. Try again.";
}
