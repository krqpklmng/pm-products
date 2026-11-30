import { accessToken, SCOPES, type ServiceAccount } from "./serviceAccount";

/** Realtime Database REST client (service account). */
export class Rtdb {
  constructor(private sa: ServiceAccount, private url: string) {}
  private async req(path: string, init: RequestInit = {}) {
    const t = await accessToken(this.sa, SCOPES.rtdb);
    const r = await fetch(`${this.url.replace(/\/$/, "")}/${path}.json`, { ...init, headers: { authorization: `Bearer ${t}`, ...init.headers } });
    if (!r.ok) throw new Error(`RTDB ${init.method ?? "GET"} ${path}: ${r.status}`);
    return r;
  }
  async get<T>(path: string): Promise<T | null> { return (await (await this.req(path)).json()) as T | null; }
  async put(path: string, data: unknown) { await this.req(path, { method: "PUT", body: JSON.stringify(data) }); }
  async del(path: string) { await this.req(path, { method: "DELETE" }); }
}
