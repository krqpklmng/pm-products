import { addDoc, collection, collectionGroup, doc, getDoc, onSnapshot, orderBy, query, serverTimestamp, setDoc, where, type DocumentData, type Query } from "firebase/firestore";
import { useEffect, useState } from "react";
import type { Client, Package, Payment, Product, Subscription, UsageReport } from "@pm/shared";
import { auth, db } from "../firebase";
import { api } from "./api";

export type WithId<T> = T & { id: string; path: string };

const DEMO = import.meta.env.MODE === "demo";
const keys = new WeakMap<object, string>();
const tag = <Q extends object>(key: string, x: Q): Q => { keys.set(x, key); return x; };
let fixtures: Record<string, unknown> = {};
export const setFixtures = (f: Record<string, unknown>) => { fixtures = f; };

export function useCollection<T>(q: Query<DocumentData> | null, deps: unknown[] = []): { rows: WithId<T>[]; loading: boolean; error: string | null } {
  if (DEMO) return { rows: ((q && fixtures[keys.get(q) ?? ""]) ?? []) as WithId<T>[], loading: false, error: null };
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const [s, setS] = useState<{ rows: WithId<T>[]; loading: boolean; error: string | null }>({ rows: [], loading: true, error: null });
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useEffect(() => {
    if (!q) return setS({ rows: [], loading: false, error: null });
    return onSnapshot(q, (snap) => setS({ rows: snap.docs.map((d) => ({ ...(d.data() as T), id: d.id, path: d.ref.path })), loading: false, error: null }), (e) => setS({ rows: [], loading: false, error: e.message }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return s;
}

export function useDocument<T>(path: string | null): { data: T | null; loading: boolean } {
  if (DEMO) return { data: ((path && fixtures[path]) ?? null) as T | null, loading: false };
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const [s, setS] = useState<{ data: T | null; loading: boolean }>({ data: null, loading: true });
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useEffect(() => {
    if (!path) return setS({ data: null, loading: false });
    return onSnapshot(doc(db, path), (d) => setS({ data: d.exists() ? (d.data() as T) : null, loading: false }), () => setS({ data: null, loading: false }));
  }, [path]);
  return s;
}

export const q = {
  clients: () => tag("clients", query(collection(db, "clients"), orderBy("name"))),
  packages: () => tag("packages", query(collection(db, "packages"), orderBy("sortOrder"))),
  products: () => tag("products", collection(db, "products")),
  subscriptionsAll: () => tag("subscriptionsAll", collectionGroup(db, "subscriptions")),
  payments: (clientId: string) => tag(`payments:${clientId}`, query(collection(db, "clients", clientId, "payments"), orderBy("date", "desc"))),
  paymentsAll: (from: number, to: number) => tag("paymentsAll", query(collectionGroup(db, "payments"), where("date", ">=", from), where("date", "<", to), orderBy("date", "desc"))),
};

async function audit(action: string, target: string, before: unknown, after: unknown) {
  await addDoc(collection(db, "auditLog"), { action, target, before: before ?? null, after: after ?? null, by: auth.currentUser?.email ?? auth.currentUser?.uid ?? "?", at: serverTimestamp() });
}

export async function saveClient(c: Client) {
  const ref = doc(db, "clients", c.id);
  const before = (await getDoc(ref)).data() ?? null;
  const { id: _id, ...data } = c;
  await setDoc(ref, { ...data, createdAt: c.createdAt ?? Date.now() });
  await audit(before ? "client.update" : "client.create", `clients/${c.id}`, before, data);
}

export async function savePackage(p: Package) {
  const { id, ...data } = p;
  await setDoc(doc(db, "packages", id), data);
  await audit("package.save", `packages/${id}`, null, data);
}

export async function saveProduct(p: Product) {
  const { id, ...data } = p;
  await setDoc(doc(db, "products", id), data);
  await audit("product.save", `products/${id}`, null, data);
}

/** Saves the subscription, then pushes it into the product app (mirror + staff claims). */
export async function saveSubscription(clientId: string, before: Subscription | null, after: Subscription, action: string): Promise<{ staffUpdated: number } | { error: string }> {
  const data = { ...after, updatedAt: Date.now(), updatedBy: auth.currentUser?.email ?? "" };
  await setDoc(doc(db, "clients", clientId, "subscriptions", after.productId), data);
  await audit(action, `clients/${clientId}/subscriptions/${after.productId}`, before, data);
  return applyLicense(clientId, after.productId);
}

export async function applyLicense(clientId: string, productId: string): Promise<{ staffUpdated: number } | { error: string }> {
  try {
    return await api<{ staffUpdated: number }>("/license/apply", { clientId, productId });
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export const loadUsage = async (): Promise<UsageReport> => DEMO ? (fixtures.usage as UsageReport) : api<UsageReport>("/usage/report", {});

export async function markFirstLogin(clientId: string, productId: string, username: string) {
  await setDoc(doc(db, "clients", clientId), { logins: { [productId]: { username, at: Date.now() } } }, { merge: true });
}

export async function recordPayment(clientId: string, p: Payment) {
  const ref = await addDoc(collection(db, "clients", clientId, "payments"), { ...p, clientId, recordedBy: auth.currentUser?.email ?? "", recordedAt: serverTimestamp() });
  await audit("payment.record", `clients/${clientId}/payments/${ref.id}`, null, p);
}
