import { create } from "zustand";
type T = { id: number; text: string; kind: "ok" | "error"; undo?: () => void };
export const useToasts = create<{ list: T[] }>(() => ({ list: [] }));
let n = 0;
const drop = (id: number) => useToasts.setState((s) => ({ list: s.list.filter((x) => x.id !== id) }));
/** Short message at the bottom. Pass `undo` to show an Undo button (kept 10 seconds). */
export function toast(text: string, kind: T["kind"] = "ok", undo?: () => void) {
  const id = ++n;
  useToasts.setState((s) => ({ list: [...s.list.filter((x) => !(undo && x.undo)), { id, text, kind, undo }] }));
  setTimeout(() => drop(id), undo ? 10000 : kind === "error" ? 7000 : 3500);
}
export function Toaster() {
  const list = useToasts((s) => s.list);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex flex-col items-center gap-2 px-4">
      {list.map((t) => (
        <div key={t.id} className={`pointer-events-auto flex max-w-md items-center gap-3 rounded-[14px] px-4 py-3 text-sm font-medium text-white shadow-lg ${t.kind === "error" ? "bg-danger" : "bg-ink"}`}>
          <span>{t.text}</span>
          {t.undo ? <button onClick={() => { drop(t.id); t.undo!(); }} className="-my-1 min-h-9 rounded-full bg-white/15 px-3 font-semibold">Undo</button> : null}
        </div>
      ))}
    </div>
  );
}
