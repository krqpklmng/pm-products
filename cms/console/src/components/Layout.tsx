import { NavLink, Outlet } from "react-router";
import { Icon, Toaster } from "@pm/ui";
import { logout, useOwner } from "../lib/owner";

const NAV: [string, string, string][] = [
  ["/clients", "Clients", "storefront"],
  ["/expiring", "Expiring soon", "event_upcoming"],
  ["/payments", "Payments", "payments"],
  ["/packages", "Packages", "inventory"],
  ["/catalog", "Products & modules", "widgets"],
  ["/system", "Devices & system", "monitor_heart"],
  ["/usage", "Token monitoring", "token"],
];

export function Layout() {
  const user = useOwner((s) => s.user);
  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col border-r border-line px-3 py-4 md:flex">
        <div className="mb-4 flex items-center gap-2.5 px-2"><img src="/icon.svg" alt="" className="size-8" /><div><p className="font-semibold leading-tight">PickleManage</p><p className="text-[13px] text-muted">Licensing</p></div></div>
        <nav className="flex flex-1 flex-col gap-0.5" aria-label="Main">
          {NAV.map(([to, label, icon]) => (
            <NavLink key={to} to={to} className={({ isActive }) => `flex h-11 items-center gap-3 rounded-[10px] px-3 text-[15px] ${isActive ? "bg-accent-soft font-semibold text-accent" : "hover:bg-fill"}`}>
              {({ isActive }) => (<><Icon name={icon} fill={isActive} className={isActive ? "text-accent" : "text-muted"} />{label}</>)}
            </NavLink>
          ))}
        </nav>
        <button onClick={() => void logout()} className="flex h-11 items-center gap-3 rounded-[10px] px-3 text-left text-[14px] text-muted hover:bg-fill" title="Sign out">
          <Icon name="logout" /><span className="truncate">{user?.email}</span>
        </button>
      </aside>
      <main className="min-w-0 flex-1 pb-24 md:pb-0"><Outlet /></main>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-10 flex overflow-x-auto border-t border-line bg-page/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {NAV.map(([to, label, icon]) => (
          <NavLink key={to} to={to} className={({ isActive }) => `flex min-h-14 min-w-[68px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${isActive ? "text-accent" : "text-muted"}`}>
            {({ isActive }) => (<><Icon name={icon} fill={isActive} /><span className="max-w-full truncate px-1">{label.split(" ")[0]}</span></>)}
          </NavLink>
        ))}
      </nav>
      <Toaster />
    </div>
  );
}

export function Page({ title, actions, children }: { title: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl px-5 py-6 md:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[length:var(--text-title)] font-semibold tracking-[-0.02em]">{title}</h1>
        {actions ? <div className="flex gap-2">{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}

export const Chip = ({ tone = "mute", children }: { tone?: "ok" | "warn" | "bad" | "mute" | "info"; children: React.ReactNode }) => {
  const c = { ok: "bg-accent-soft text-accent", warn: "bg-[#FFF7ED] text-[#9A3412]", bad: "bg-[#FEF2F2] text-danger", mute: "bg-fill text-muted", info: "bg-[#EFF6FF] text-[#1D4ED8]" }[tone];
  return <span className={`inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-[13px] font-medium ${c}`}>{children}</span>;
};

export const Empty = ({ icon, title, children }: { icon: string; title: string; children?: React.ReactNode }) => (
  <div className="rounded-[var(--radius-card)] border border-dashed border-border px-6 py-12 text-center">
    <Icon name={icon} size={30} className="text-muted" />
    <p className="mt-3 font-semibold">{title}</p>
    {children ? <div className="mt-1 text-muted">{children}</div> : null}
  </div>
);
