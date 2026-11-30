import { Icon } from "./Icon";
export function FullScreenMessage({ icon, title, children }: { icon: string; title: string; children?: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="max-w-sm text-center">
        <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent"><Icon name={icon} size={30} fill /></div>
        <h1 className="text-[22px] font-semibold tracking-tight">{title}</h1>
        <div className="mt-2 text-muted">{children}</div>
      </div>
    </main>
  );
}
