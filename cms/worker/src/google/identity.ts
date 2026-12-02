import { accessToken, SCOPES, type ServiceAccount } from "./serviceAccount";

const base = (sa: ServiceAccount) => `https://identitytoolkit.googleapis.com/v1/projects/${sa.project_id}`;
async function call(sa: ServiceAccount, path: string, body: unknown) {
  const t = await accessToken(sa, SCOPES.cloud);
  const r = await fetch(base(sa) + path, { method: "POST", headers: { authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { localId?: string; error?: { message?: string } };
  if (!r.ok) throw new Error(j.error?.message ?? `identitytoolkit ${path} ${r.status}`);
  return j;
}

/** Creates an email/password user; returns its uid. Throws "EMAIL_EXISTS" when taken. */
export async function createUser(sa: ServiceAccount, email: string, password: string, displayName: string): Promise<string> {
  const j = await call(sa, "/accounts", { email, password, displayName });
  return j.localId!;
}
export async function setClaims(sa: ServiceAccount, uid: string, claims: Record<string, unknown> | null): Promise<void> {
  await call(sa, "/accounts:update", { localId: uid, customAttributes: JSON.stringify(claims ?? {}) });
}
export async function setDisabled(sa: ServiceAccount, uid: string, disabled: boolean): Promise<void> {
  await call(sa, "/accounts:update", { localId: uid, disableUser: disabled });
}
export async function setPassword(sa: ServiceAccount, uid: string, password: string): Promise<void> {
  await call(sa, "/accounts:update", { localId: uid, password });
}
/** Deletes a user, freeing its email and linked Google identity. A user that is already gone counts as deleted. */
export async function deleteUser(sa: ServiceAccount, uid: string): Promise<void> {
  try { await call(sa, "/accounts:delete", { localId: uid }); }
  catch (e) { if (!String((e as Error).message).includes("USER_NOT_FOUND")) throw e; }
}
