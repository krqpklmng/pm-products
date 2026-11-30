import type { LicenseMirror, ModuleGrant, ModuleId, ModuleState, Package, Subscription } from "./types";

const DAY = 86_400_000;
const bump = (s: Subscription, patch: Partial<Subscription>): Subscription => ({ ...s, ...patch, version: s.version + 1 });

/** Assign (or change to) a package. Copies modules and limits; keeps free/addon grants. */
export function assignPackage(sub: Subscription | null, pkg: Package, startsAt: number, termDays = pkg.defaultTermDays): Subscription {
  const expiresAt = startsAt + termDays * DAY;
  const kept = Object.fromEntries(Object.entries(sub?.modules ?? {}).filter(([, g]) => g.source !== "package"));
  const fromPkg = Object.fromEntries(pkg.modules.map((id) => [id, { source: "package", startsAt, expiresAt } satisfies ModuleGrant]));
  const base = {
    productId: pkg.productId,
    packageId: pkg.id,
    packageName: pkg.name,
    status: sub?.status === "suspended" ? "suspended" : sub?.status ?? "active",
    limits: { ...pkg.limits },
    modules: { ...kept, ...fromPkg },
  } satisfies Omit<Subscription, "version">;
  return sub ? bump(sub, base) : { ...base, version: 1 };
}

export const addModule = (s: Subscription, id: ModuleId, grant: ModuleGrant): Subscription =>
  bump(s, { modules: { ...s.modules, [id]: { ...grant } } });

export function removeModule(s: Subscription, id: ModuleId): Subscription {
  const { [id]: _gone, ...rest } = s.modules;
  return bump(s, { modules: rest });
}

export const renew = (s: Subscription, ids: ModuleId[], expiresAt: number): Subscription =>
  bump(s, {
    modules: Object.fromEntries(
      Object.entries(s.modules).map(([id, g]) => [id, ids.includes(id) ? { ...g, expiresAt } : g]),
    ),
  });

/** Works on a Subscription or a LicenseMirror. Expired at `now >= expiresAt`. */
export function moduleState(lic: Pick<Subscription | LicenseMirror, "status" | "modules"> | null | undefined, id: ModuleId, nowMs: number): ModuleState {
  const g = lic?.modules[id];
  if (!lic || !g) return "absent";
  if (lic.status === "suspended") return "readonly";
  return nowMs < g.expiresAt ? "active" : "readonly";
}

export function expiringSoon(s: Pick<Subscription | LicenseMirror, "modules">, nowMs: number, days: number) {
  return Object.entries(s.modules)
    .filter(([, g]) => g.expiresAt <= nowMs + days * DAY)
    .map(([moduleId, g]) => ({ moduleId, expiresAt: g.expiresAt, expired: g.expiresAt <= nowMs }))
    .sort((a, b) => a.expiresAt - b.expiresAt);
}

export const toMirror = (s: Subscription): LicenseMirror => ({
  status: s.status,
  packageName: s.packageName,
  modules: Object.fromEntries(Object.entries(s.modules).map(([id, g]) => [id, { expiresAt: g.expiresAt }])),
  limits: { ...s.limits },
  version: s.version,
});
