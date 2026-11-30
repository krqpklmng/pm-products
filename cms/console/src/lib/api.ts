import { auth } from "../firebase";
import { API_BASE } from "../env";

const MESSAGES: Record<string, string> = {
  owner_only: "This account isn't the platform owner.",
  client_not_found: "Client not found.",
  subscription_not_found: "This client has no subscription for that product yet.",
  username_taken: "That username already exists at this venue.",
  bad_username: "Use lowercase letters, numbers, dots or dashes for the username.",
  weak_password: "Use a password with at least 6 characters.",
  bad_setup_key: "That setup key doesn't match the one saved in the Worker.",
};

/** Calls the pm-platform Worker as the owner. Throws an Error with a readable message. */
export async function api<T = { ok: true }>(path: string, body: unknown): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  const r = await fetch(API_BASE + path, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { error?: string; detail?: string };
  if (!r.ok) throw new Error(MESSAGES[j.error ?? ""] ?? j.detail ?? `Worker error (${r.status}).`);
  return j as T;
}
