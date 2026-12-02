import { verifyIdToken } from "./google/idToken";
import { licensingFs, makeProductCtx, productConfig, type Env, type ProductConfig, type ProductUser } from "./context";
import { firebaseUsage } from "./google/monitoring";
import { handleUsageReport, handleUsageSync } from "./routes/usage";
import { parseServiceAccount } from "./google/serviceAccount";
import { handleClaimsRefresh, handleStaffCreate, handleStaffDelete, handleStaffUpdate } from "./routes/staff";
import { handleCoachCreate, handleCoachInvite, handleCoachLink, handleCoachUpdate } from "./routes/coaches";
import { handleCoachNotify, handleCoachPushToken } from "./routes/push";
import { handleSessionClaim, handleSessionRelease } from "./routes/sessions";
import { handleLicenseApply, handleTenantBootstrap } from "./routes/license";
import { reclub } from "./routes/reclub";
import { handleOwnerClaim } from "./routes/owner";
import { setClaims } from "./google/identity";
import type { Result } from "./routes/http";

function cors(env: Env, req: Request): Record<string, string> {
  const allowed = (env.ALLOWED_ORIGINS ?? "*").split(",").map((s) => s.trim());
  const origin = req.headers.get("origin") ?? "";
  const allow = allowed.includes("*") ? "*" : allowed.includes(origin) ? origin : allowed[0] ?? "";
  return { "access-control-allow-origin": allow, "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "authorization,content-type", "content-type": "application/json; charset=utf-8", vary: "origin" };
}

const bearer = (req: Request) => /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "")?.[1] ?? null;

/** Verifies a product user's token. Tenant and role come only from claims. */
async function productUser(env: Env, req: Request, productId: string, needClaims = true): Promise<ProductUser | { uid: string; noClaims: true } | null> {
  const tok = bearer(req);
  if (!tok) return null;
  const p = await verifyIdToken(tok, productConfig(env, productId).projectId);
  if (typeof p.t === "string" && typeof p.r === "string") return { uid: p.sub!, tenant: p.t, role: p.r, name: (p.name as string) ?? undefined };
  return needClaims ? null : { uid: p.sub!, noClaims: true };
}

async function isOwner(env: Env, req: Request): Promise<boolean> {
  const tok = bearer(req);
  if (!tok) return false;
  const sa = parseServiceAccount(env.LICENSING_SA, "LICENSING_SA");
  const p = await verifyIdToken(tok, sa.project_id);
  return p.pa === true;
}

async function route(env: Env, req: Request, url: URL, H: Record<string, string>): Promise<Response> {
  const json = (r: Result) => new Response(JSON.stringify(r.body), { status: r.status, headers: H });
  const body = req.method === "POST" ? ((await req.json().catch(() => ({}))) as Record<string, any>) : {};
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const productId = (body.productId as string) || url.searchParams.get("product") || "pos";

  if (path === "/" ) return json({ status: 200, body: { service: "pm-platform", ok: true } });
  if (path === "/reclub" && req.method === "GET") return reclub(url.searchParams, H);

  // ---- one-time owner setup ----
  if (path === "/owner/claim" && req.method === "POST") {
    const tok = bearer(req);
    if (!tok) return json({ status: 401, body: { error: "sign_in_required" } });
    const sa = parseServiceAccount(env.LICENSING_SA, "LICENSING_SA");
    const p = await verifyIdToken(tok, sa.project_id);
    return json(await handleOwnerClaim(body, { uid: p.sub!, email: p.email as string | undefined }, env.OWNER_SETUP_KEY as string | undefined, (uid, c) => setClaims(sa, uid, c)));
  }

  // ---- owner (Licensing Console) ----
  if (path === "/license/apply" || path === "/tenant/bootstrap") {
    if (!(await isOwner(env, req))) return json({ status: 403, body: { error: "owner_only" } });
    const ctx = makeProductCtx(env, productId);
    const lic = licensingFs(env);
    return json(path === "/license/apply" ? await handleLicenseApply(lic, ctx, body) : await handleTenantBootstrap(lic, ctx, body));
  }

  // ---- token monitoring ----
  if (path === "/usage/sync" && req.method === "POST") return json(await handleUsageSync(licensingFs(env), body, bearer(req), env.USAGE_SYNC_KEY as string | undefined));
  if (path === "/usage/report" && req.method === "POST") {
    if (!(await isOwner(env, req))) return json({ status: 403, body: { error: "owner_only" } });
    const secrets = ["LICENSING_SA", ...Object.values(JSON.parse(env.PRODUCTS || "{}") as Record<string, ProductConfig>).map((p) => p.saSecret)];
    return json(await handleUsageReport(licensingFs(env), () => Promise.all([...new Set(secrets)].map((s) => firebaseUsage(parseServiceAccount(env[s] as string | undefined, s))))));
  }

  // ---- product users ----
  if (path === "/claims/refresh") {
    const u = await productUser(env, req, productId, false);
    if (!u) return json({ status: 401, body: { error: "sign_in_required" } });
    return json(await handleClaimsRefresh(makeProductCtx(env, productId), u.uid, body.tenant));
  }
  // public booking page: a request was just saved (acts only on a real pending request, once)
  if (path === "/coach/notify" && req.method === "POST") return json(await handleCoachNotify(makeProductCtx(env, productId), body));
  const routes: Record<string, (c: ReturnType<typeof makeProductCtx>, u: ProductUser, b: any) => Promise<Result>> = {
    "/staff/create": handleStaffCreate,
    "/staff/update": handleStaffUpdate,
    "/staff/delete": handleStaffDelete,
    "/coach/create": handleCoachCreate,
    "/coach/invite": handleCoachInvite,
    "/coach/link": handleCoachLink,
    "/coach/update": handleCoachUpdate,
    "/coach/push-token": handleCoachPushToken,
    "/sessions/claim": handleSessionClaim,
    "/sessions/release": handleSessionRelease,
  };
  const h = routes[path];
  if (h && req.method === "POST") {
    const u = await productUser(env, req, productId);
    if (!u || "noClaims" in u) return json({ status: 401, body: { error: "sign_in_required" } });
    return json(await h(makeProductCtx(env, productId), u, body));
  }
  return json({ status: 404, body: { error: "not_found" } });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const H = cors(env, req);
    if (req.method === "OPTIONS") return new Response(null, { headers: H });
    try {
      return await route(env, req, new URL(req.url), H);
    } catch (e) {
      const msg = (e as Error).message ?? "error";
      const auth = /token|signature|audience|issuer|key id|malformed/.test(msg);
      return new Response(JSON.stringify({ error: auth ? "invalid_token" : "server_error", detail: msg }), { status: auth ? 401 : 500, headers: H });
    }
  },
};
