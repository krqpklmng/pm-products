import { accessToken, SCOPES, type ServiceAccount } from "./serviceAccount";

type Value =
  | { nullValue: null } | { booleanValue: boolean } | { integerValue: string } | { doubleValue: number }
  | { stringValue: string } | { arrayValue: { values?: Value[] } } | { mapValue: { fields?: Record<string, Value> } }
  | { timestampValue: string };

export function encodeValue(v: unknown): Value {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encodeValue) } };
  return { mapValue: { fields: encodeFields(v as Record<string, unknown>) } };
}
export const encodeFields = (o: Record<string, unknown>): Record<string, Value> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, encodeValue(v)]));

export function decodeValue(v: Value): unknown {
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("stringValue" in v) return v.stringValue;
  if ("timestampValue" in v) return Date.parse(v.timestampValue);
  if ("arrayValue" in v) return (v.arrayValue.values ?? []).map(decodeValue);
  return decodeDoc({ fields: v.mapValue.fields ?? {} });
}
export const decodeDoc = (d: { fields?: Record<string, Value> }): Record<string, unknown> =>
  Object.fromEntries(Object.entries(d.fields ?? {}).map(([k, v]) => [k, decodeValue(v)]));

/** Tiny Firestore REST client (service account, bypasses security rules). */
export class Firestore {
  constructor(private sa: ServiceAccount) {}
  private base = () => `https://firestore.googleapis.com/v1/projects/${this.sa.project_id}/databases/(default)/documents`;
  private async req(path: string, init: RequestInit = {}) {
    const t = await accessToken(this.sa, SCOPES.cloud);
    return fetch(this.base() + "/" + path, { ...init, headers: { authorization: `Bearer ${t}`, "content-type": "application/json", ...init.headers } });
  }
  async get<T = Record<string, unknown>>(path: string): Promise<T | null> {
    const r = await this.req(path);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Firestore get ${path}: ${r.status}`);
    return decodeDoc((await r.json()) as { fields?: Record<string, Value> }) as T;
  }
  /** Replaces the whole document, or only `mergeFields` when given. */
  async set(path: string, data: Record<string, unknown>, mergeFields?: string[]): Promise<void> {
    const mask = mergeFields ? "?" + mergeFields.map((f) => `updateMask.fieldPaths=${encodeURIComponent(f)}`).join("&") : "";
    const r = await this.req(path + mask, { method: "PATCH", body: JSON.stringify({ fields: encodeFields(data) }) });
    if (!r.ok) throw new Error(`Firestore set ${path}: ${r.status} ${await r.text()}`);
  }
  async list<T = Record<string, unknown>>(collection: string): Promise<(T & { id: string })[]> {
    const out: (T & { id: string })[] = [];
    let token = "";
    do {
      const r = await this.req(`${collection}?pageSize=300${token ? `&pageToken=${token}` : ""}`);
      if (!r.ok) throw new Error(`Firestore list ${collection}: ${r.status}`);
      const j = (await r.json()) as { documents?: { name: string; fields?: Record<string, Value> }[]; nextPageToken?: string };
      for (const d of j.documents ?? []) out.push({ ...(decodeDoc(d) as T), id: d.name.split("/").pop()! });
      token = j.nextPageToken ?? "";
    } while (token);
    return out;
  }
}
