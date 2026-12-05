import { peso, type MenuItem, type VariantGroup } from "@pm/shared";
import { Icon, Sheet } from "@pm/ui";

type P = MenuItem & { id: string };

/** Pick a size of an item. Out-of-stock sizes can still be picked, same as a single product. */
export function SizeSheet({ g, qtyOf, readOnly, onPick, onMinus, onClose }: { g: VariantGroup<P> | null; qtyOf: (id: string) => number; readOnly: boolean; onPick: (p: P) => void; onMinus: (p: P) => void; onClose: () => void }) {
  const sizes = (g?.sizes ?? []).filter((s) => s.available !== false), lo = Math.min(...sizes.map((s) => s.price));
  return (
    <Sheet open={!!g} onClose={onClose} title={g?.group ?? ""}>
      <p className="-mt-2 mb-3 text-[15px] text-muted">Pick a size</p>
      <div className="grid grid-cols-3 gap-2">
        {sizes.map((s) => {
          const n = s.stockQty ?? 0, out = s.trackStock && n <= 0, low = s.trackStock && !out && n <= (s.lowStockThreshold ?? -1), q = qtyOf(s.id);
          const stock = !s.trackStock ? null : out ? "Out" : `${n} left`;
          return (
            <div key={s.id} className={`relative flex min-h-16 flex-col items-center justify-center rounded-[var(--radius-field)] border p-2 text-center ${q ? "border-accent bg-accent-soft" : out ? "border-danger/30 bg-danger/5" : "border-line"}`}>
              <button disabled={readOnly} onClick={() => onPick(s)} className="absolute inset-0 rounded-[var(--radius-field)] disabled:cursor-not-allowed" aria-label={`Add ${s.name}${stock ? `, ${stock}` : ""}${q ? `, ${q} in order` : ""}`} />
              <b className={`pointer-events-none text-[17px] font-semibold ${out && !q ? "text-muted" : ""}`}>{s.variant?.label ?? s.name}</b>
              <span className={`pointer-events-none text-[13px] ${out ? "text-danger" : low ? "text-[#9A3412]" : "text-muted"}`}>
                {[stock, s.price !== lo ? peso(s.price) : null, q ? `${q} in order` : null].filter(Boolean).join(" · ") || " "}
              </span>
              {q && !readOnly ? <button onClick={() => onMinus(s)} aria-label={`Remove one ${s.name}`} className="absolute right-0 top-0 grid size-11 place-items-center"><span className="grid size-7 place-items-center rounded-full border border-line bg-surface text-ink"><Icon name="remove" size={18} /></span></button> : null}
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}
