import { auth } from "@/firebase/init";
import { API_BASE } from "@/env";

export class ApiError extends Error {
  constructor(public status: number, public code: string, public data: unknown) { super(code); }
}

/** Calls the pm-platform Worker with the signed-in user's ID token. */
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  const r = await fetch(API_BASE + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, (data as { error?: string }).error ?? "request_failed", data);
  return data as T;
}
