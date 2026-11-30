import { useEffect, useState } from "react";
import { onSnapshot, type DocumentReference, type Query } from "firebase/firestore";

/** Live list for admin screens (not kept in the global store). */
export function useLiveQuery<T>(q: Query | null, deps: unknown[]): { rows: (T & { id: string })[]; loading: boolean; error: string | null } {
  const [s, setS] = useState<{ rows: (T & { id: string })[]; loading: boolean; error: string | null }>({ rows: [], loading: true, error: null });
  useEffect(() => {
    if (!q) return setS({ rows: [], loading: false, error: null });
    return onSnapshot(q, (x) => setS({ rows: x.docs.map((d) => ({ ...(d.data() as T), id: d.id })), loading: false, error: null }), (e) => setS({ rows: [], loading: false, error: e.message }));
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return s;
}
export function useLiveDoc<T>(r: DocumentReference | null, deps: unknown[]): { data: T | null; loading: boolean } {
  const [s, setS] = useState<{ data: T | null; loading: boolean }>({ data: null, loading: true });
  useEffect(() => {
    if (!r) return setS({ data: null, loading: false });
    return onSnapshot(r, (d) => setS({ data: (d.data() as T) ?? null, loading: false }), () => setS({ data: null, loading: false }));
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return s;
}
