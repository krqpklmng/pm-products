import { useState } from "react";
import { POS_MODULES, type ModuleDef, type Product } from "@pm/shared";
import { Button, Card, Field, Icon, Sheet, toast } from "@pm/ui";
import { Chip, Empty, Page } from "../components/Layout";
import { q, saveProduct, useCollection } from "../lib/data";

const POS_SEED: Product = {
  id: "pos", name: "PicklePOS", active: true,
  modules: POS_MODULES.map(([id, name, description, core]) => ({ id, name, description, ...(core ? { core: true } : {}) })),
};

export function CatalogPage() {
  const products = useCollection<Product>(q.products());
  const [adding, setAdding] = useState<Product | null>(null);
  const hasPos = products.rows.some((p) => p.id === "pos");
  return (
    <Page title="Products & modules" actions={hasPos ? null : <Button onClick={async () => { await saveProduct(POS_SEED); toast("PicklePOS added with its modules"); }}><Icon name="add" />Add PicklePOS</Button>}>
      <p className="-mt-3 mb-6 max-w-2xl text-muted">Module codes are what the apps check, so they never change once a client uses them. You can rename how a module is shown.</p>
      {!products.loading && !products.rows.length ? <Empty icon="widgets" title="No products yet">Add PicklePOS to start selling it.</Empty> : null}
      <div className="space-y-6">
        {products.rows.map((p) => (
          <Card key={p.id} className="overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
              <div><h2 className="text-lg font-semibold">{p.name}</h2><p className="text-sm text-muted">Product code {p.id}</p></div>
              <Button variant="tinted" onClick={() => setAdding(p)}><Icon name="add" />Add module</Button>
            </div>
            <ul className="divide-y divide-border">
              {p.modules.map((m) => <ModuleRow key={m.id} product={p} m={m} />)}
            </ul>
          </Card>
        ))}
      </div>
      {adding ? <AddModule product={adding} onClose={() => setAdding(null)} /> : null}
    </Page>
  );
}

function ModuleRow({ product, m }: { product: Product; m: ModuleDef }) {
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(m.name);
  const [desc, setDesc] = useState(m.description ?? "");
  return (
    <li className="flex min-h-[56px] items-center gap-3 px-5 py-2">
      <div className="min-w-0 flex-1"><p className="font-medium">{m.name} {m.core ? <Chip tone="info">Always included</Chip> : null}</p><p className="truncate text-sm text-muted">{m.id}{m.description ? `, ${m.description}` : ""}</p></div>
      <button title="Rename" aria-label={`Rename ${m.name}`} onClick={() => setEdit(true)} className="grid size-11 place-items-center rounded-full bg-fill text-muted"><Icon name="edit" /></button>
      <Sheet open={edit} onClose={() => setEdit(false)} title={`Rename ${m.name}`} footer={<><Button variant="plain" onClick={() => setEdit(false)}>Cancel</Button><Button disabled={!name.trim()} onClick={async () => {
        await saveProduct({ ...product, modules: product.modules.map((x) => (x.id === m.id ? { ...x, name: name.trim(), description: desc.trim() } : x)) });
        toast("Module saved"); setEdit(false);
      }}>Save module</Button></>}>
        <div className="space-y-4"><Field label="Name" value={name} onChange={(e) => setName(e.target.value)} /><Field label="Description" value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
      </Sheet>
    </li>
  );
}

function AddModule({ product, onClose }: { product: Product; onClose: () => void }) {
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const code = id.trim().replace(/[^A-Za-z0-9]/g, "");
  const dup = product.modules.some((m) => m.id === code);
  return (
    <Sheet open onClose={onClose} title={`Add a module to ${product.name}`} footer={<><Button variant="plain" onClick={onClose}>Cancel</Button><Button disabled={!code || dup || !name.trim()} onClick={async () => {
      await saveProduct({ ...product, modules: [...product.modules, { id: code, name: name.trim(), description: desc.trim() }] });
      toast(`${name.trim()} added`); onClose();
    }}>Add module</Button></>}>
      <div className="space-y-4">
        <Field label="Module code" value={id} onChange={(e) => setId(e.target.value)} hint="Letters and numbers only, e.g. tournaments. The app must know this code." error={dup ? "This code exists." : undefined} />
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <Field label="Description" value={desc} onChange={(e) => setDesc(e.target.value)} />
      </div>
    </Sheet>
  );
}
