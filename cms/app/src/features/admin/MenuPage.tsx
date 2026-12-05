import { useMemo, useState } from "react";
import { doc, query, serverTimestamp, where, writeBatch } from "firebase/firestore";
import { bySize, groupKey, packagePrice, peso, priceChanged, productBlock, variantName, type Category, type MenuItem, type ModifierGroup, type PackageComponent } from "@pm/shared";
import { Banner, Button, Card, Field, Icon, Segmented, Select, Sheet, toast } from "@pm/ui";
import { db } from "@/firebase/init";
import { col, ref, useLive } from "@/data/live";
import { audit } from "@/data/writes";
import { logPrice } from "@/data/priceLog";
import { useLiveQuery } from "@/data/useQuery";
import { useTabLevel } from "@/lib/useTab";
import { fromCentavos, toCentavos } from "@/lib/money";
import { AdminPage } from "./AdminPage";
import { useMembershipOn } from "@/lib/modules";

type Item = MenuItem & { id: string };

async function save(coll: string, id: string | null, data: Record<string, unknown>, summary: string, tenant: string, extra?: (b: ReturnType<typeof writeBatch>) => void) {
  const b = writeBatch(db), r = id ? ref(tenant, coll, id) : doc(col(tenant, coll));
  b.set(r, { ...data, updatedAt: serverTimestamp(), ...(id ? {} : { createdAt: serverTimestamp() }) }, { merge: true });
  audit(b, summary, null, "menu", coll, r.id);
  extra?.(b);
  await b.commit();
  return r.id;
}

export default function MenuPage() {
  const ro = useTabLevel("a_menu") !== "edit";
  const tenant = useLive((s) => s.tenant)!;
  const [view, setView] = useState<"items" | "categories" | "options">("items");
  const cats = useLiveQuery<Category>(tenant ? col(tenant, "categories") : null, [tenant]);
  const items = useLiveQuery<MenuItem>(tenant ? query(col(tenant, "products"), where("active", "==", true)) : null, [tenant]);
  const groups = useLiveQuery<ModifierGroup>(tenant ? col(tenant, "modifierGroups") : null, [tenant]);
  const sortedCats = [...cats.rows].sort((a, b) => (a.sortOrder ?? 1e6) - (b.sortOrder ?? 1e6) || a.name.localeCompare(b.name));
  return (
    <AdminPage readOnly={ro}>
      <Segmented label="Menu section" value={view} onChange={setView} options={[["items", "Items"], ["categories", "Categories"], ["options", "Options"]]} />
      {view === "items" ? <Items ro={ro} tenant={tenant} items={items.rows} cats={sortedCats} groups={groups.rows} /> : view === "categories" ? <Cats ro={ro} tenant={tenant} cats={sortedCats} items={items.rows} /> : <Groups ro={ro} tenant={tenant} groups={groups.rows} />}
    </AdminPage>
  );
}

function Items({ ro, tenant, items, cats, groups }: { ro: boolean; tenant: string; items: Item[]; cats: (Category & { id: string })[]; groups: ModifierGroup[] }) {
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Item | "new" | null>(null);
  const list = items.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const byCat = cats.map((c) => ({ c, rows: list.filter((p) => p.categoryId === c.id).sort((a, b) => (a.sortOrder ?? 1e6) - (b.sortOrder ?? 1e6) || a.name.localeCompare(b.name)) })).filter((x) => x.rows.length);
  const orphans = list.filter((p) => !cats.some((c) => c.id === p.categoryId));
  return (
    <>
      <div className="flex flex-wrap gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search items" aria-label="Search items" className="min-h-11 min-w-0 flex-1 rounded-[var(--radius-field)] bg-fill px-3.5 outline-none ring-accent focus:ring-2" />
        {ro ? null : <Button onClick={() => setEdit("new")} disabled={!cats.length}><Icon name="add" />New item</Button>}
      </div>
      {!cats.length ? <p className="text-muted">Add a category first, then add items to it.</p> : null}
      {(() => { const L = items.filter((p) => productBlock(p) === "coachFee"); return L.length ? <Banner kind="warn" icon="sports">{L.length} coaching package{L.length > 1 ? "s need a" : " needs a"} coach fee: {L.map((p) => p.name).join(", ")}. {L.length > 1 ? "They" : "It"} can't be booked until the fee is set.</Banner> : null; })()}
      {[...byCat, ...(orphans.length ? [{ c: { id: "", name: "No category" } as Category & { id: string }, rows: orphans }] : [])].map(({ c, rows }) => (
        <section key={c.id}>
          <h2 className="mb-2 text-sm text-muted">{c.name}</h2>
          <Card className="divide-y divide-border overflow-hidden">
            {rows.map((p) => (
              <button key={p.id} onClick={() => setEdit(p)} className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-bg">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{p.name}{p.favorite ? <Icon name="star" fill size={16} className="ml-1.5 align-[-2px] text-[#D97706]" /> : null}</p>
                  <p className="truncate text-sm text-muted">{[p.type === "package" ? `Package of ${(p.components ?? []).length}` : null, p.trackStock ? `${p.stockQty ?? 0} in stock` : null, p.available === false ? "Unavailable" : null, (p.modifierGroupIds ?? []).length ? `${p.modifierGroupIds!.length} option group${p.modifierGroupIds!.length > 1 ? "s" : ""}` : null].filter(Boolean).join(", ") || " "}</p>
                </div>
                <span className="font-medium num">{peso(p.price)}</span>
                <Icon name="chevron_right" className="text-muted" />
              </button>
            ))}
          </Card>
        </section>
      ))}
      {edit ? <ItemSheet ro={ro} tenant={tenant} item={edit === "new" ? null : edit} cats={cats} groups={groups} items={items} onClose={() => setEdit(null)} /> : null}
    </>
  );
}

function ItemSheet({ ro, tenant, item, cats, groups, items, onClose }: { ro: boolean; tenant: string; item: Item | null; cats: (Category & { id: string })[]; groups: ModifierGroup[]; items: Item[]; onClose: () => void }) {
  const [v, setV] = useState({
    name: item?.name ?? "", categoryId: item?.categoryId ?? cats[0]?.id ?? "", price: item ? fromCentavos(item.price) : "",
    favorite: !!item?.favorite, available: item?.available !== false, trackStock: !!item?.trackStock, stock: String(item?.stockQty ?? 0), low: String(item?.lowStockThreshold ?? 5),
    groups: item?.modifierGroupIds ?? [], sortOrder: String(item?.sortOrder ?? ""), isPkg: item?.type === "package", needsCoach: !!item?.needsCoach, coachFee: item?.coachFee != null ? fromCentavos(item.coachFee) : "",
    memberPrice: item?.memberPrice != null ? fromCentavos(item.memberPrice) : "",
    vg: item?.variant?.group ?? "", vl: item?.variant?.label ?? "", renameAll: true,
  });
  const memOn = useMembershipOn(), con = useLive((s) => (item ? s.consign[item.id] : undefined));
  const [comps, setComps] = useState<{ productId: string; qty: string; price: string }[]>((item?.components ?? []).map((c) => ({ productId: c.productId, qty: String(c.qty), price: fromCentavos(c.price) })));
  const [busy, setBusy] = useState(false);
  const fee = v.isPkg && v.needsCoach && v.coachFee.trim() !== "" ? toCentavos(v.coachFee) : null, feeOk = !v.isPkg || !v.needsCoach || (fee != null && Number.isFinite(fee) && fee >= 0);
  const pkgTotal = packagePrice(comps.map((c) => ({ price: toCentavos(c.price) || 0 })), feeOk ? fee : null);
  const singles = useMemo(() => items.filter((p) => p.type !== "package" && p.id !== item?.id).sort((a, b) => a.name.localeCompare(b.name)), [items, item]);
  const price = v.isPkg ? pkgTotal : toCentavos(v.price);
  const sized = !v.isPkg && !!v.vg.trim() && !!v.vl.trim();
  const siblings = item && groupKey(item) ? items.filter((p) => p.id !== item.id && groupKey(p) === groupKey(item)) : [];
  const groupNow = sized ? items.filter((p) => p.id !== item?.id && groupKey(p) === groupKey({ categoryId: v.categoryId, variant: { group: v.vg, label: v.vl } })) : [];
  const dupSize = groupNow.find((p) => p.variant!.label.trim().toLowerCase() === v.vl.trim().toLowerCase());
  const renamed = siblings.length > 0 && !!item?.variant && v.vg.trim() !== item.variant.group.trim();
  const valid = (sized || v.name.trim()) && !dupSize && (!v.isPkg ? !!v.vg.trim() === !!v.vl.trim() : true) && v.categoryId && price >= 0 && (!v.isPkg || (comps.length && comps.every((c) => c.productId && Number(c.qty) > 0))) && feeOk;

  async function submit() {
    setBusy(true);
    try {
      const components: PackageComponent[] = comps.map((c) => {
        const x = items.find((p) => p.id === c.productId)!;
        return { productId: c.productId, name: x.name, categoryId: x.categoryId, qty: Number(c.qty), price: toCentavos(c.price) || 0, track: !!x.trackStock, mods: x.modifierGroupIds ?? [] };
      });
      const name = sized ? variantName(v.vg, v.vl) : v.name.trim();
      const data: Record<string, unknown> = {
        name, categoryId: v.categoryId, price, favorite: v.favorite, available: v.available, active: true,
        modifierGroupIds: v.isPkg ? [] : v.groups, sortOrder: v.sortOrder.trim() === "" ? null : Number(v.sortOrder),
        searchKeywords: name.toLowerCase().split(/\s+/).filter((w) => w && w !== "–"),
        variant: sized ? { group: v.vg.trim(), label: v.vl.trim() } : null,
        ...(memOn && !item?.membershipPlanId ? { memberPrice: v.memberPrice.trim() === "" ? null : Math.max(0, toCentavos(v.memberPrice) || 0) } : {}),
        ...(v.isPkg ? { type: "package", components, trackStock: false, stockQty: null, needsCoach: v.needsCoach, coachFee: v.needsCoach ? fee : null } : { type: null, components: null, needsCoach: null, coachFee: null, trackStock: v.trackStock, lowStockThreshold: v.trackStock ? Number(v.low) || 0 : null }),
        ...(!item ? { stockQty: !v.isPkg && v.trackStock ? Number(v.stock) || 0 : null, sold: false, imageUrl: "" } : {}),
      };
      const rest = renamed && v.renameAll ? siblings : [];
      const id = await save("products", item?.id ?? null, data, `${item ? "item edited" : "item created"}: ${name}${rest.length ? `, renamed ${rest.length} other sizes` : ""}`, tenant, (b) => rest.forEach((p) => {
        const n = variantName(v.vg, p.variant!.label);
        b.update(ref(tenant, "products", p.id), { name: n, variant: { group: v.vg.trim(), label: p.variant!.label }, searchKeywords: n.toLowerCase().split(/\s+/).filter((w) => w && w !== "–"), updatedAt: serverTimestamp() });
      }));
      if (priceChanged(item ?? null, price)) logPrice({ productId: id, name, categoryId: v.categoryId, from: item!.price, to: price });
      toast(item ? `${name} saved` : `${name} added`); onClose();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  async function remove() {
    if (!item || !confirm(`Remove ${item.name} from the menu? Past orders keep it.`)) return;
    await save("products", item.id, { active: false }, `item removed: ${item.name}`, tenant);
    toast(`${item.name} removed`); onClose();
  }

  return (
    <Sheet open onClose={onClose} title={item ? (ro ? item.name : `Edit ${item.name}`) : "New item"}
      footer={ro ? <Button onClick={onClose}>Close</Button> : <>{item ? <Button variant="plain" className="mr-auto text-danger" onClick={() => void remove()}>Remove</Button> : null}<Button variant="plain" onClick={onClose}>Cancel</Button><Button busy={busy} disabled={!valid} onClick={() => void submit()}>{item ? "Save item" : "Add item"}</Button></>}>
      <fieldset disabled={ro} className="space-y-4">
        {sized ? <div><p className="mb-1.5 text-sm font-medium text-muted">Name</p><p className="flex min-h-11 items-center font-semibold">{variantName(v.vg, v.vl)}</p></div>
          : <Field label="Name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />}
        {con?.active ? <p className="flex items-center gap-2 text-[14px] text-muted"><Icon name="storefront" size={18} />Consigned by {con.consignorName}. Change it in Consignment.</p> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Category" value={v.categoryId} onChange={(e) => setV({ ...v, categoryId: e.target.value })}>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          {v.isPkg ? <div><p className="mb-1.5 text-sm font-medium text-muted">Price</p><p className="flex min-h-11 items-center text-lg font-semibold num">{peso(pkgTotal)}</p></div>
            : <Field label="Price (₱)" inputMode="decimal" value={v.price} onChange={(e) => setV({ ...v, price: e.target.value })} />}
        </div>
        {memOn && !item?.membershipPlanId ? <Field label="Member price (₱, optional)" inputMode="decimal" value={v.memberPrice} onChange={(e) => setV({ ...v, memberPrice: e.target.value })} hint="For active members. Blank = regular price, 0 = free." /> : null}
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          {([["favorite", "Show in Favorites"], ["available", "Available to sell"], ["isPkg", "Package of other items"]] as const).map(([k, l]) => (
            <label key={k} className="flex min-h-11 items-center gap-2.5"><input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={v[k]} disabled={k === "isPkg" && !!item} onChange={(e) => setV({ ...v, [k]: e.target.checked })} />{l}</label>
          ))}
        </div>
        {v.isPkg ? (
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-muted">What's in the package</legend>
            <div className="space-y-2">
              {comps.map((c, i) => (
                <div key={i} className="grid grid-cols-[1fr_72px_110px_44px] items-end gap-2">
                  <Select label={i ? " " : "Item"} value={c.productId} onChange={(e) => { const x = items.find((p) => p.id === e.target.value); setComps(comps.map((y, k) => (k === i ? { ...y, productId: e.target.value, price: y.price || (x ? fromCentavos(x.price) : "") } : y))); }}>
                    <option value="">Choose…</option>{singles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </Select>
                  <Field label={i ? " " : "Qty"} inputMode="numeric" value={c.qty} onChange={(e) => setComps(comps.map((y, k) => (k === i ? { ...y, qty: e.target.value.replace(/\D/g, "") } : y)))} />
                  <Field label={i ? " " : "Price (₱)"} inputMode="decimal" value={c.price} onChange={(e) => setComps(comps.map((y, k) => (k === i ? { ...y, price: e.target.value } : y)))} />
                  <button aria-label="Remove from package" title="Remove" onClick={() => setComps(comps.filter((_, k) => k !== i))} className="grid size-11 place-items-center rounded-full text-muted hover:bg-fill"><Icon name="close" /></button>
                </div>
              ))}
              <Button variant="tinted" onClick={() => setComps([...comps, { productId: "", qty: "1", price: "" }])}><Icon name="add" />Add an item</Button>
              <p className="text-sm text-muted">Each item's price is its share of the package for sales reports. Stock is taken from each item. Options come from each item.</p>
              <label className="flex min-h-11 items-start justify-between gap-3 pt-2">
                <span>Needs a coach<span className="block text-sm text-muted">A coach is picked when booking. The coach fee goes to the coach. Needs a Court Rental item for the hours.</span></span>
                <input type="checkbox" role="switch" checked={v.needsCoach} onChange={(e) => setV({ ...v, needsCoach: e.target.checked })} className="mt-1 size-6 shrink-0 accent-[var(--color-accent)]" />
              </label>
              {v.needsCoach ? <>
                <Field label="Coach fee (₱)" inputMode="decimal" value={v.coachFee} onChange={(e) => setV({ ...v, coachFee: e.target.value })} placeholder="800"
                  hint={feeOk ? "Same for every coach. Coaching can't be booked until this is set." : "Enter the coach fee as a peso amount (0 is allowed)."} />
                {feeOk ? <p className="num rounded-[var(--radius-field)] bg-bg px-3.5 py-2.5 text-sm">{[...comps.filter((c) => c.productId).map((c) => `${items.find((p) => p.id === c.productId)?.name ?? "Item"} ${peso(toCentavos(c.price) || 0)}`), `Coach fee ${peso(fee ?? 0)}`].join(" + ")} = <b>{peso(pkgTotal)}</b></p> : null}
              </> : null}
            </div>
          </fieldset>
        ) : (
          <>
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-muted">Sizes (optional)</legend>
              <div className="grid grid-cols-[1fr_120px] gap-3">
                <Field label="Item name" value={v.vg} placeholder="Pickleball Shirt" onChange={(e) => setV({ ...v, vg: e.target.value })} />
                <Field label="Size" value={v.vl} placeholder="M" onChange={(e) => setV({ ...v, vl: e.target.value })} />
              </div>
              <p className="mt-1.5 text-sm text-muted">{dupSize ? <span className="text-danger">{v.vg.trim()} already has size {dupSize.variant!.label}.</span> : !!v.vg.trim() !== !!v.vl.trim() ? "Fill in both, or leave both empty." : "Each size is its own item with its own stock. Sizes of one item show as one tile on the POS."}</p>
              {renamed ? <label className="mt-2 flex min-h-11 items-center gap-2.5"><input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={v.renameAll} onChange={(e) => setV({ ...v, renameAll: e.target.checked })} />Rename all {siblings.length + 1} sizes</label> : null}
              {item?.variant && !ro ? <AddSizes tenant={tenant} item={item} have={[item, ...siblings].map((p) => p.variant!.label)} /> : null}
            </fieldset>
            <label className="flex min-h-11 items-center gap-2.5"><input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={v.trackStock} onChange={(e) => setV({ ...v, trackStock: e.target.checked })} />Track stock</label>
            {v.trackStock ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {item ? <div><p className="mb-1.5 text-sm font-medium text-muted">In stock</p><p className="flex min-h-11 items-center font-semibold num">{item.stockQty ?? 0} <span className="ml-2 text-sm font-normal text-muted">change it with a restock</span></p></div>
                  : <Field label="Starting stock" inputMode="numeric" value={v.stock} onChange={(e) => setV({ ...v, stock: e.target.value.replace(/[^\d-]/g, "") })} />}
                <Field label="Warn when stock is at or below" inputMode="numeric" value={v.low} onChange={(e) => setV({ ...v, low: e.target.value.replace(/\D/g, "") })} />
              </div>
            ) : null}
            {groups.length ? (
              <fieldset>
                <legend className="mb-1.5 text-sm font-medium text-muted">Options to ask when adding it</legend>
                <div className="flex flex-wrap gap-2">
                  {groups.filter((g) => g.active !== false).map((g) => {
                    const on = v.groups.includes(g.id);
                    return <button key={g.id} type="button" aria-pressed={on} onClick={() => setV({ ...v, groups: on ? v.groups.filter((x) => x !== g.id) : [...v.groups, g.id] })} className={`min-h-11 rounded-[var(--radius-field)] px-4 ${on ? "bg-accent font-semibold text-white" : "bg-fill"}`}>{g.name}</button>;
                  })}
                </div>
              </fieldset>
            ) : null}
          </>
        )}
        <Field label="Order in the menu (optional)" inputMode="numeric" value={v.sortOrder} onChange={(e) => setV({ ...v, sortOrder: e.target.value.replace(/\D/g, "") })} hint="Lower numbers show first." />
      </fieldset>
    </Sheet>
  );
}

const SIZE_CHIPS = ["XS", "S", "M", "L", "XL", "2XL", "3XL"];
/** Copies a saved size into new sizes, one product each. Stock starts at 0, filled by a restock. */
function AddSizes({ tenant, item, have }: { tenant: string; item: Item; have: string[] }) {
  const [open, setOpen] = useState(false), [pick, setPick] = useState<string[]>([]), [other, setOther] = useState(""), [busy, setBusy] = useState(false);
  const has = (l: string) => [...have, ...pick].some((x) => x.trim().toLowerCase() === l.trim().toLowerCase());
  const chips = [...new Set([...SIZE_CHIPS, ...pick])].sort(bySize);
  async function add() {
    setBusy(true);
    try {
      const b = writeBatch(db), g = item.variant!.group;
      for (const l of pick) {
        const r = doc(col(tenant, "products")), name = variantName(g, l);
        b.set(r, {
          name, categoryId: item.categoryId, price: item.price, favorite: !!item.favorite, available: item.available !== false, active: true,
          modifierGroupIds: item.modifierGroupIds ?? [], sortOrder: item.sortOrder ?? null, memberPrice: item.memberPrice ?? null,
          type: null, components: null, needsCoach: null, coachFee: null, trackStock: !!item.trackStock, lowStockThreshold: item.lowStockThreshold ?? null,
          stockQty: item.trackStock ? 0 : null, sold: false, imageUrl: item.imageUrl ?? "", variant: { group: g, label: l },
          searchKeywords: name.toLowerCase().split(/\s+/).filter((w) => w && w !== "–"), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
        });
      }
      audit(b, `sizes added to ${g}: ${pick.join(", ")}`, null, "menu", "products", item.id);
      await b.commit();
      toast(`${pick.length} size${pick.length > 1 ? "s" : ""} added`); setPick([]); setOpen(false);
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  if (!open) return <Button variant="tinted" className="mt-2" onClick={() => setOpen(true)}><Icon name="add" />Add sizes</Button>;
  return (
    <div className="mt-3 rounded-[var(--radius-card)] bg-bg p-3.5">
      <p className="mb-2 text-sm text-muted">Price, category, options and stock settings are copied from {item.variant!.label}. Stock starts at 0.</p>
      <div className="flex flex-wrap gap-2">
        {chips.map((l) => { const exists = have.some((x) => x.toLowerCase() === l.toLowerCase()), on = pick.includes(l); return (
          <button key={l} type="button" disabled={exists} aria-pressed={on} onClick={() => setPick(on ? pick.filter((x) => x !== l) : [...pick, l])}
            className={`min-h-11 min-w-14 rounded-[var(--radius-field)] px-3 font-medium ${exists ? "bg-fill text-muted" : on ? "bg-accent text-white" : "border border-line bg-surface"}`}>{l}</button>); })}
      </div>
      <div className="mt-2 flex items-end gap-2">
        <Field className="flex-1" label="Other size" value={other} placeholder="Youth" onChange={(e) => setOther(e.target.value)} />
        <Button variant="tinted" disabled={!other.trim() || has(other)} onClick={() => { setPick([...pick, other.trim()]); setOther(""); }}>Add</Button>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="plain" onClick={() => { setOpen(false); setPick([]); }}>Cancel</Button>
        <Button busy={busy} disabled={!pick.length} onClick={() => void add()}>{pick.length ? `Add ${pick.length} size${pick.length > 1 ? "s" : ""}` : "Add sizes"}</Button>
      </div>
    </div>
  );
}

function Cats({ ro, tenant, cats, items }: { ro: boolean; tenant: string; cats: (Category & { id: string })[]; items: Item[] }) {
  const [edit, setEdit] = useState<(Category & { id: string }) | "new" | null>(null);
  const [name, setName] = useState("");
  const [order, setOrder] = useState("");
  const [active, setActive] = useState(true);
  const [events, setEvents] = useState(false);
  const open = (c: (Category & { id: string }) | "new") => { setEdit(c); setName(c === "new" ? "" : c.name); setOrder(c === "new" ? String(cats.length) : String(c.sortOrder ?? "")); setActive(c === "new" ? true : c.active !== false); setEvents(c !== "new" && c.stream === "events"); };
  return (
    <>
      {ro ? null : <div className="flex justify-end"><Button onClick={() => open("new")}><Icon name="add" />New category</Button></div>}
      <Card className="divide-y divide-border overflow-hidden">
        {cats.map((c) => (
          <button key={c.id} onClick={() => open(c)} className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left hover:bg-bg">
            <span className="flex-1 font-medium">{c.name}</span>
            <span className="text-sm text-muted">{items.filter((p) => p.categoryId === c.id).length} items{c.active === false ? ", hidden" : ""}</span>
            <Icon name="chevron_right" className="text-muted" />
          </button>
        ))}
        {!cats.length ? <p className="p-4 text-muted">No categories yet. Add Drinks, Food or Court services to start.</p> : null}
      </Card>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "New category" : "Edit category"}
        footer={ro ? <Button onClick={() => setEdit(null)}>Close</Button> : <><Button variant="plain" onClick={() => setEdit(null)}>Cancel</Button><Button disabled={!name.trim()} onClick={async () => {
          await save("categories", edit === "new" ? null : edit!.id, { name: name.trim(), sortOrder: Number(order) || 0, active, stream: events ? "events" : null, ...(edit === "new" ? { icon: name.trim() } : {}) }, `category ${edit === "new" ? "created" : "edited"}: ${name.trim()}`, tenant);
          toast("Category saved"); setEdit(null);
        }}>Save category</Button></>}>
        <fieldset disabled={ro} className="space-y-4">
          <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <Field label="Order (lower shows first)" inputMode="numeric" value={order} onChange={(e) => setOrder(e.target.value.replace(/\D/g, ""))} />
          <label className="flex min-h-11 items-center gap-2.5"><input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={active} onChange={(e) => setActive(e.target.checked)} />Show on the POS</label>
          <label className="flex min-h-11 items-start gap-2.5"><input type="checkbox" className="mt-0.5 size-5 accent-[var(--color-accent)]" checked={events} onChange={(e) => setEvents(e.target.checked)} />
            <span>Count as events income<span className="block text-sm text-muted">Sales in this category show as Events and tournaments in Analytics.</span></span></label>
        </fieldset>
      </Sheet>
    </>
  );
}

function Groups({ ro, tenant, groups }: { ro: boolean; tenant: string; groups: ModifierGroup[] }) {
  const [edit, setEdit] = useState<ModifierGroup | "new" | null>(null);
  const [v, setV] = useState({ name: "", selection: "single" as ModifierGroup["selection"], required: false, active: true, opts: "" });
  const open = (g: ModifierGroup | "new") => {
    setEdit(g);
    setV(g === "new" ? { name: "", selection: "single", required: false, active: true, opts: "" } : { name: g.name, selection: g.selection, required: !!g.required, active: g.active !== false, opts: g.options.map((o) => `${o.name}${o.priceDelta ? ` | ${o.priceDelta / 100}` : ""}`).join("\n") });
  };
  async function submit() {
    const old = Object.fromEntries((edit !== "new" && edit ? edit.options : []).map((o) => [o.name, o.id]));
    const options = v.opts.split("\n").map((x) => x.trim()).filter(Boolean).map((x) => { const [n, p] = x.split("|"); const name = n!.trim(); return { id: old[name] ?? crypto.randomUUID().slice(0, 6), name, priceDelta: Math.round(parseFloat(p ?? "0") * 100) || 0, default: false }; });
    if (!options.length) return toast("Add at least one option.", "error");
    await save("modifierGroups", edit === "new" ? null : edit!.id, { name: v.name.trim(), selection: v.selection, required: v.required, minSelect: v.required ? 1 : 0, maxSelect: v.selection === "single" ? 1 : options.length, options, active: v.active }, `options ${edit === "new" ? "created" : "edited"}: ${v.name.trim()}`, tenant);
    toast("Options saved"); setEdit(null);
  }
  return (
    <>
      <div className="flex items-center justify-between gap-3"><p className="text-muted">Choices asked when an item is added, like the coach or paddle brand.</p>{ro ? null : <Button onClick={() => open("new")}><Icon name="add" />New option group</Button>}</div>
      <Card className="divide-y divide-border overflow-hidden">
        {groups.map((g) => (
          <button key={g.id} onClick={() => open(g)} className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-bg">
            <div className="min-w-0 flex-1"><p className="font-medium">{g.name}</p><p className="truncate text-sm text-muted">{g.options.map((o) => o.name).join(", ")}</p></div>
            <span className="text-sm text-muted">{g.selection === "single" ? "Choose one" : "Choose any"}{g.required ? ", required" : ""}{g.active === false ? ", off" : ""}</span>
            <Icon name="chevron_right" className="text-muted" />
          </button>
        ))}
        {!groups.length ? <p className="p-4 text-muted">No option groups yet.</p> : null}
      </Card>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "New option group" : "Edit option group"}
        footer={ro ? <Button onClick={() => setEdit(null)}>Close</Button> : <><Button variant="plain" onClick={() => setEdit(null)}>Cancel</Button><Button disabled={!v.name.trim()} onClick={() => void submit()}>Save options</Button></>}>
        <fieldset disabled={ro} className="space-y-4">
          <Field label="Name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="e.g. Coach" />
          <div><p className="mb-1.5 text-sm font-medium text-muted">Customer picks</p><Segmented label="Selection" value={v.selection} onChange={(s) => setV({ ...v, selection: s })} options={[["single", "One"], ["multiple", "Any number"]]} /></div>
          <label className="flex min-h-11 items-center gap-2.5"><input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={v.required} onChange={(e) => setV({ ...v, required: e.target.checked })} />Must choose before adding</label>
          <div>
            <label htmlFor="opts" className="mb-1.5 block text-sm font-medium text-muted">Options, one per line</label>
            <textarea id="opts" rows={6} value={v.opts} onChange={(e) => setV({ ...v, opts: e.target.value })} placeholder={"Coach Ana\nCoach Ben | 100"} className="w-full rounded-[var(--radius-field)] bg-fill px-3.5 py-2.5 outline-none ring-accent focus:ring-2" />
            <p className="mt-1.5 text-[13px] text-muted">Add an extra price after a bar, like "Large | 20".</p>
          </div>
          <label className="flex min-h-11 items-center gap-2.5"><input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} />In use</label>
        </fieldset>
      </Sheet>
    </>
  );
}
