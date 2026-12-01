/** Licensing types shared by the Licensing Console, the Worker and product apps. Times in ms unless noted. */
export type ModuleId = string;
export type SubscriptionStatus = "trial" | "active" | "suspended";
export type ModuleSource = "package" | "addon" | "free";
export type ModuleState = "active" | "readonly" | "absent";

export interface Limits { staff: number; courts: number; devices: number; /** coach logins; missing = 3 */ coaches?: number }

export interface ModuleDef { id: ModuleId; name: string; description?: string; core?: boolean }

export interface Product { id: string; name: string; active: boolean; modules: ModuleDef[] }

export interface Package {
  id: string;
  productId: string;
  name: string;
  active: boolean;
  modules: ModuleId[];
  limits: Limits;
  defaultTermDays: number;
  listPrice?: number; // centavos, display only
  notes?: string;
  sortOrder?: number;
}

export interface ModuleGrant { source: ModuleSource; startsAt: number; expiresAt: number; note?: string }

export interface Client {
  id: string;
  name: string;
  slug: string; // tenantId in product apps
  status: "active" | "suspended";
  contact?: { person?: string; mobile?: string; email?: string };
  notes?: string;
  createdAt?: number;
}

export interface Subscription {
  productId: string;
  packageId: string | null;
  packageName: string | null;
  status: SubscriptionStatus;
  limits: Limits;
  modules: Record<ModuleId, ModuleGrant>;
  version: number;
  updatedAt?: number;
  updatedBy?: string;
}

export interface Payment {
  id?: string;
  date: number;
  amountCentavos: number;
  method: "cash" | "gcash" | "bank" | "other";
  reference?: string;
  productId: string;
  covers?: { packageId?: string; modules?: ModuleId[]; periodFrom?: number; periodTo?: number };
  notes?: string;
}

/** What the Worker writes to companies/{t}/license/current in a product project. */
export interface LicenseMirror {
  status: SubscriptionStatus;
  packageName: string | null;
  modules: Record<ModuleId, { expiresAt: number }>;
  limits: Limits;
  version: number;
}

/** Custom claims on a product user's ID token. `m` values are unix SECONDS. */
export interface Claims {
  t: string;
  r: string;
  lv: number;
  m: Record<ModuleId, number>;
  lim: { courts: number };
}
