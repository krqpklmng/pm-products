import { useState } from "react";
import type { Package, Product } from "@pm/shared";
import { Button, Card, Field, Icon, Select, Sheet, toast } from "@pm/ui";
import { Chip, Empty, Page } from "../components/Layout";
import { q, savePackage, useCollection } from "../lib/data";
import { slugify } from "../lib/helpers";

export function PackagesPage() {
  const pkgs = useCollection<Package>(q.packages());
  const products = useCollection<Product>(q.products());
  const [edit, setEdit] = useState<Package | null>(null);
  const pname = (id: string) => products.rows.find((p) => p.id === id)?.name ?? id;
  const blank = (): Package => ({ id: "", productId: products.rows[0]?.id ?? "pos", name: "", active: true, modules: ["core"], limits: { staff: 5, courts: 4, devices: 2, coaches: 3 }, defaultTermDays: 30, sortOrder: pkgs.rows.length + 1 });

  return (
    <Page title="Packages" actions={<Button onClick={() => setEdit(blank())} disabled={!products.rows.length}><Icon name="add" />New package</Button>}>
      <p className="-mt-3 mb-6 max-w-2xl text-muted">A package is a template. Assigning it copies its modules and limits to the client, so editing a package later never changes clients who already have it.</p>
      {!pkgs.loading && pkgs.rows.length === 0 ? <Empty icon="inventory" title="No packages yet">{products.rows.length ? "Create a package such as Basic or Pro." : "Add a product in Products & modules first."}</Empty> : (
        <div className="grid gap-4 sm:grid-cols-2">
          {pkgs.rows.map((p) => {
            const prod = products.rows.find((x) => x.id === p.productId);
            return (
              <Card key={p.id} className="flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div><h2 className="text-lg font-semibold">{p.name}</h2><p className="text-sm text-muted">{pname(p.productId)}, {p.defaultTermDays} days{p.listPrice ? `, ₱${(p.listPrice / 100).toLocaleString("en-PH")}` : ""}</p></div>
                  {p.active ? null : <Chip>Hidden</Chip>}
                </div>
                <ul className="mt-3 flex flex-wrap gap-1.5">{p.modules.map((m) => <li key={m}><Chip tone="ok">{prod?.modules.find((x) => x.id === m)?.name ?? m}</Chip></li>)}</ul>
                <p className="mt-3 text-sm text-muted">{p.limits.staff} staff, {p.limits.courts} courts, {p.limits.devices} devices at once, {p.limits.coaches ?? 3} coaches</p>
                <div className="mt-auto pt-4"><Button variant="tinted" onClick={() => setEdit(p)}>Edit package</Button></div>
              </Card>
            );
          })}
        </div>
      )}
      {edit ? <PackageSheet pkg={edit} products={products.rows} taken={pkgs.rows.map((p) => p.id)} onClose={() => setEdit(null)} /> : null}
    </Page>
  );
}

function PackageSheet({ pkg, products, taken, onClose }: { pkg: Package; products: Product[]; taken: string[]; onClose: () => void }) {
  const isNew = !pkg.id;
  const [p, setP] = useState(pkg);
  const [price, setPrice] = useState(pkg.listPrice ? String(pkg.listPrice / 100) : "");
  const prod = products.find((x) => x.id === p.productId);
  const id = isNew ? slugify(`${p.productId}-${p.name}`) : p.id;
  const dup = isNew && taken.includes(id);
  const num = (s: string) => Math.max(1, parseInt(s.replace(/\D/g, "") || "0", 10) || 1);
  return (
    <Sheet open onClose={onClose} title={isNew ? "New package" : `Edit ${pkg.name}`}
      footer={<><Button variant="plain" onClick={onClose}>Cancel</Button><Button disabled={!p.name.trim() || dup || !p.modules.length} onClick={async () => {
        const c = Math.round(parseFloat(price) * 100);
        await savePackage({ ...p, id, name: p.name.trim(), listPrice: c > 0 ? c : undefined });
        toast(isNew ? `${p.name.trim()} created` : `${p.name.trim()} saved`); onClose();
      }}>{isNew ? "Create package" : "Save package"}</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} error={dup ? "A package with this name exists." : undefined} />
          <Select label="Product" value={p.productId} disabled={!isNew} onChange={(e) => setP({ ...p, productId: e.target.value, modules: [] })}>{products.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
        </div>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-muted">Modules</legend>
          <div className="divide-y divide-border rounded-[var(--radius-field)] border border-line">
            {prod?.modules.map((m) => (
              <label key={m.id} className="flex min-h-11 items-center gap-3 px-3 py-2">
                <input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={p.modules.includes(m.id)} disabled={m.core}
                  onChange={(e) => setP({ ...p, modules: e.target.checked ? [...p.modules, m.id] : p.modules.filter((x) => x !== m.id) })} />
                <span className="flex-1"><span className="block">{m.name}</span>{m.description ? <span className="block text-[13px] text-muted">{m.description}</span> : null}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Staff logins" inputMode="numeric" value={String(p.limits.staff)} onChange={(e) => setP({ ...p, limits: { ...p.limits, staff: num(e.target.value) } })} />
          <Field label="Courts" inputMode="numeric" value={String(p.limits.courts)} onChange={(e) => setP({ ...p, limits: { ...p.limits, courts: num(e.target.value) } })} />
          <Field label="Devices at once" inputMode="numeric" value={String(p.limits.devices)} onChange={(e) => setP({ ...p, limits: { ...p.limits, devices: num(e.target.value) } })} />
          <Field label="Coaches" inputMode="numeric" value={String(p.limits.coaches ?? 3)} onChange={(e) => setP({ ...p, limits: { ...p.limits, coaches: num(e.target.value) } })} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Default length (days)" inputMode="numeric" value={String(p.defaultTermDays)} onChange={(e) => setP({ ...p, defaultTermDays: num(e.target.value) })} />
          <Field label="List price (₱, optional)" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        </div>
        <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={p.active} onChange={(e) => setP({ ...p, active: e.target.checked })} />Show when assigning packages</label>
      </div>
    </Sheet>
  );
}
