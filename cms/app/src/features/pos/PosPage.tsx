import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { bookHrs, groupVariants, needsOptions, peso, productBlock, type MenuItem, type VariantGroup } from "@pm/shared";
import { useModuleActive } from "@/lib/modules";
import { Banner, Button, Icon, Sheet } from "@pm/ui";
import { useLive } from "@/data/live";
import { useSession } from "@/stores/session";
import { useTabLevel } from "@/lib/useTab";
import { useCart } from "./cartStore";
import { CartPanel, useTotals } from "./CartPanel";
import { catIcon, GroupCard, ProductCard } from "./ProductGrid";
import { SizeSheet } from "./SizeSheet";
import { OptionsSheet } from "./OptionsSheet";
import { PaymentSheet } from "./PaymentSheet";
import { OpenShiftSheet } from "@/features/shift/ShiftSheets";
import { useMembershipOn } from "@/lib/modules";
import { MEM_CAT, memberPriced, todayISO } from "@pm/shared";

export function PosPage() {
  const tenant = useSession((s) => s.claims?.t);
  const level = useTabLevel("pos");
  const readOnly = level !== "edit";
  const { categories, products, groups, shift, ready, error } = useLive();
  const cart = useCart();
  const { due, account } = useTotals();
  const memOn = useMembershipOn();
  const settingsAll = useLive((st) => st.settings);
  const isMember = memOn && memberPriced(account, settingsAll, todayISO());
  useEffect(() => { if (tenant) cart.load(tenant); }, [tenant]); // eslint-disable-line react-hooks/exhaustive-deps
  const [cat, setCat] = useState<string>("fav");
  const [term, setTerm] = useState("");
  const [opts, setOpts] = useState<(MenuItem & { id: string }) | null>(null);
  const [sizesKey, setSizes] = useState<string | null>(null);
  const bookOn = useModuleActive("bookings");
  const [sheet, setSheet] = useState<"pay" | "open" | "cart" | null>(null);

  const hasFav = products.some((p) => p.favorite);
  const curCat = cat === "fav" && !hasFav ? "all" : cat;
  const list = useMemo(() => {
    const q = term.trim().toLowerCase();
    const rank = (id: string) => { const i = categories.findIndex((c) => c.id === id); return i < 0 ? 999 : i; };
    return products
      .filter((p) => memOn || !p.membershipPlanId)
      .filter((p) => (q ? p.name.toLowerCase().includes(q) || (p.searchKeywords ?? []).join(" ").includes(q) : curCat === "all" ? true : curCat === "fav" ? !!p.favorite : p.categoryId === curCat))
      .sort((a, b) => rank(a.categoryId) - rank(b.categoryId));
  }, [products, categories, curCat, term, memOn]);
  const tiles = useMemo(() => groupVariants(list), [list]);
  const sizes = (tiles.find((t) => "kind" in t && t.key === sizesKey) as VariantGroup<MenuItem & { id: string }> | undefined) ?? null;
  const qtyOf = (id: string) => cart.items.filter((l) => l.productId === id).reduce((s, l) => s + l.qty, 0);
  const count = cart.items.reduce((s, l) => s + l.qty, 0);

  const add = (p: MenuItem & { id: string }) => {
    const b = productBlock(p);
    if (p.available === false || b === "coachFee" || (b && !((b === "membership" && memOn) || (b === "booking" && bookOn)))) return;
    if (b === "booking" || needsOptions(p, groups)) setOpts(p); else cart.add(p);
  };
  const pay = () => { if (!shift) setSheet("open"); else setSheet("pay"); };
  // sent here by a verified GCash booking: go straight to Take payment, after opening a shift if needed
  const loc = useLocation(), nav = useNavigate();
  const [auto, setAuto] = useState(() => !!(loc.state as { takePayment?: boolean } | null)?.takePayment);
  useEffect(() => { if (loc.state) nav(loc.pathname, { replace: true, state: null }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!auto) return;
    if (!count || readOnly) return setAuto(false);
    if (shift) { setSheet("pay"); setAuto(false); } else setSheet("open");
  }, [auto, !shift]); // eslint-disable-line react-hooks/exhaustive-deps
  const chips = [...(hasFav ? [{ id: "fav", name: "Favorites" }] : []), { id: "all", name: "All" }, ...categories.filter((c) => memOn || c.id !== MEM_CAT)];

  return (
    <div className="flex h-full min-h-0">
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="space-y-3 px-5 pb-3 pt-4">
          {error ? <Banner kind="danger" icon="error">{error}</Banner> : null}
          {readOnly ? <Banner kind="info" icon="visibility">You can view the menu but not take orders. Ask an admin for access.</Banner> : null}
          <div className="relative">
            <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" size={20} />
            <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search items" aria-label="Search items"
              className="min-h-11 w-full rounded-[var(--radius-field)] bg-fill pl-11 pr-3.5 outline-none ring-accent focus:ring-2" />
          </div>
          <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]" role="tablist" aria-label="Categories">
            {chips.map((c) => (
              <button key={c.id} role="tab" aria-selected={curCat === c.id} onClick={() => { setCat(c.id); setTerm(""); }}
                className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[15px] ${curCat === c.id ? "bg-accent font-semibold text-white" : "bg-fill text-ink"}`}>
                <Icon name={catIcon(c)} size={18} fill={curCat === c.id} />{c.name}
              </button>
            ))}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-5 pb-28 lg:pb-6">
          {!ready.menu ? <p className="py-10 text-center text-muted">Loading the menu…</p> : list.length === 0 ? (
            <div className="py-16 text-center text-muted">
              <Icon name={term ? "search_off" : "restaurant_menu"} size={32} />
              <p className="mt-2 font-medium text-ink">{term ? "No items match" : products.length ? "No items in this category" : "No menu yet"}</p>
              <p>{term ? "Try another word or clear the search." : products.length ? "Pick another category." : "Add categories and items in Settings, Menu."}</p>
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
              {tiles.map((p) => "kind" in p ? (
                <GroupCard key={p.key} g={p} qty={p.sizes.reduce((s, x) => s + qtyOf(x.id), 0)} readOnly={readOnly} onOpen={() => setSizes(p.key)}
                  onMinus={() => { const inCart = p.sizes.filter((x) => qtyOf(x.id)); if (inCart.length === 1) cart.minusProduct(inCart[0]!.id); else setSizes(p.key); }} />
              ) : <ProductCard key={p.id} p={p} qty={qtyOf(p.id)} readOnly={readOnly} allowPlans={memOn} allowBooking={bookOn} member={isMember} onAdd={() => add(p)} onMinus={() => cart.minusProduct(p.id)} />)}
            </div>
          )}
        </div>
      </section>

      <aside className="hidden w-[380px] shrink-0 border-l border-line lg:block"><CartPanel readOnly={readOnly} onPay={pay} /></aside>

      {count ? (
        <div className="fixed inset-x-0 bottom-[calc(56px+env(safe-area-inset-bottom))] z-10 px-4 pb-3 md:bottom-0 lg:hidden">
          <Button className="h-14 w-full justify-between px-5 text-[17px]" onClick={() => setSheet("cart")}>
            <span>Review order, {count} {count === 1 ? "item" : "items"}</span><span className="num">{peso(due)}</span>
          </Button>
        </div>
      ) : null}
      <Sheet open={sheet === "cart"} onClose={() => setSheet(null)} title="Order">
        <div className="-mx-6 -my-4 h-[70dvh]"><CartPanel readOnly={readOnly} onPay={pay} /></div>
      </Sheet>

      <SizeSheet g={sizes} qtyOf={qtyOf} readOnly={readOnly} onClose={() => setSizes(null)} onPick={(p) => { setSizes(null); add(p); }} onMinus={(p) => cart.minusProduct(p.id)} />
      <OptionsSheet product={opts} groups={groups} hours={opts && bookOn ? bookHrs(opts) : 0} cartSlots={cart.items.flatMap((l) => l.booking?.slots ?? [])}
        onClose={() => setOpts(null)} onAdd={(m, n, bk, co) => opts && cart.add(opts, m, n, bk, co)} />
      <PaymentSheet open={sheet === "pay"} onClose={() => setSheet(null)} />
      <OpenShiftSheet open={sheet === "open"} onClose={() => setSheet(null)} />
    </div>
  );
}
