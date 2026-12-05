import { groupStatus, peso, productBlock, statusText, type Category, type MenuItem, type VariantGroup } from "@pm/shared";
import { Icon } from "@pm/ui";

const IC: Record<string, string> = { drink: "local_cafe", beer: "sports_bar", cocktail: "local_bar", food: "restaurant", snack: "fastfood", court: "sports_tennis", merch: "shopping_bag", coach: "sports", paddle: "sports_tennis", ball: "sports_baseball" };
export const catIcon = (c: Pick<Category, "id" | "name" | "icon">) =>
  c.id === "all" ? "apps" : c.id === "fav" ? "star" : /^[a-z_]+$/.test(c.icon ?? "") ? c.icon! : IC[Object.keys(IC).find((k) => c.name.toLowerCase().includes(k)) ?? ""] ?? "category";

const BLOCK = { booking: "Court Bookings isn't in your plan", membership: "Turn on Membership in Settings", coachFee: "Set the coach fee in Menu first" };

export function ProductCard({ p, qty, readOnly, allowPlans, allowBooking, member, onAdd, onMinus }: { p: MenuItem & { id: string }; qty: number; readOnly: boolean; allowPlans?: boolean; allowBooking?: boolean; member?: boolean; onAdd: () => void; onMinus: () => void }) {
  const raw = productBlock(p);
  const block = (raw === "membership" && allowPlans) || (raw === "booking" && allowBooking) ? null : raw;
  const off = p.available === false || !!block || readOnly;
  const out = p.trackStock && (p.stockQty ?? 0) <= 0;
  const low = p.trackStock && !out && (p.stockQty ?? 0) <= (p.lowStockThreshold ?? -1);
  const status = p.available === false ? "Unavailable" : block ? BLOCK[block] : out ? "Out of stock" : low ? `${p.stockQty} left` : null;
  return (
    <div className={`relative flex min-h-[112px] flex-col rounded-[var(--radius-card)] border bg-surface p-3.5 text-left transition ${qty ? "border-accent shadow-[var(--shadow-lift)]" : "border-line hover:shadow-[var(--shadow-lift)]"} ${off ? "opacity-55" : ""}`}>
      <button disabled={off} onClick={onAdd} className="absolute inset-0 rounded-[var(--radius-card)] disabled:cursor-not-allowed" aria-label={`Add ${p.name}${qty ? `, ${qty} in order` : ""}`} />
      <p className="pointer-events-none line-clamp-2 pr-7 font-medium leading-snug">{p.name}</p>
      <p className="pointer-events-none mt-1 font-semibold num text-ink">{member && p.memberPrice != null && !p.membershipPlanId ? <>{peso(p.memberPrice)} <s className="font-normal text-muted">{peso(p.price)}</s></> : peso(p.price)}</p>
      {status ? <p className={`pointer-events-none mt-auto pt-1.5 text-[13px] ${out || p.available === false ? "text-danger" : block ? "text-muted" : "text-[#9A3412]"}`}>{status}</p> : null}
      {qty ? (
        <>
          <span className="pointer-events-none absolute right-2.5 top-2.5 grid min-w-6 place-items-center rounded-full bg-accent px-1.5 text-[13px] font-semibold text-white num">{qty}</span>
          {readOnly ? null : (
            <div className="relative mt-auto flex items-center gap-1 self-end pt-2">
              <button onClick={onMinus} aria-label={`Remove one ${p.name}`} className="grid size-9 place-items-center rounded-full bg-fill text-ink"><Icon name="remove" size={20} /></button>
              <button onClick={onAdd} aria-label={`Add one ${p.name}`} className="grid size-9 place-items-center rounded-full bg-accent-soft text-accent"><Icon name="add" size={20} /></button>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}

/** One tile for an item sold in sizes. Tap opens the size sheet. */
export function GroupCard({ g, qty, readOnly, onOpen, onMinus }: { g: VariantGroup<MenuItem & { id: string }>; qty: number; readOnly: boolean; onOpen: () => void; onMinus: () => void }) {
  const live = g.sizes.filter((s) => s.available !== false);
  const prices = live.map((s) => s.price), lo = Math.min(...prices), hi = Math.max(...prices);
  const st = groupStatus(live), status = !live.length ? "Unavailable" : statusText(st), red = !live.length || st.allOut;
  return (
    <div className={`relative flex min-h-[112px] flex-col rounded-[var(--radius-card)] border bg-surface p-3.5 text-left transition ${qty ? "border-accent shadow-[var(--shadow-lift)]" : "border-line hover:shadow-[var(--shadow-lift)]"} ${!live.length || readOnly ? "opacity-55" : ""}`}>
      <button disabled={!live.length || readOnly} onClick={onOpen} className="absolute inset-0 rounded-[var(--radius-card)] disabled:cursor-not-allowed" aria-label={`Pick a size of ${g.group}${qty ? `, ${qty} in order` : ""}`} />
      <p className="pointer-events-none line-clamp-2 pr-7 font-medium leading-snug">{g.group}</p>
      <p className="pointer-events-none mt-1 font-semibold num text-ink">{live.length ? (lo === hi ? peso(lo) : `${peso(lo)} – ${peso(hi)}`) : null}</p>
      <p className="pointer-events-none flex items-center gap-1 text-[13px] text-muted"><Icon name="straighten" size={15} />{g.sizes.length} sizes</p>
      {status ? <p className={`pointer-events-none mt-auto pt-1.5 text-[13px] ${red ? "text-danger" : "text-[#9A3412]"}`}>{status}</p> : null}
      {qty ? (
        <>
          <span className="pointer-events-none absolute right-2.5 top-2.5 grid min-w-6 place-items-center rounded-full bg-accent px-1.5 text-[13px] font-semibold text-white num">{qty}</span>
          {readOnly ? null : (
            <div className="relative mt-auto flex items-center gap-1 self-end pt-2">
              <button onClick={onMinus} aria-label={`Remove one ${g.group}`} className="grid size-9 place-items-center rounded-full bg-fill text-ink"><Icon name="remove" size={20} /></button>
              <button onClick={onOpen} aria-label={`Add a ${g.group}`} className="grid size-9 place-items-center rounded-full bg-accent-soft text-accent"><Icon name="add" size={20} /></button>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
