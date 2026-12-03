import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation } from "react-router";
import { expiringSoon, POS_MODULES, roleName, TAB_MODULE, moduleState } from "@pm/shared";
import { useSession } from "@/stores/session";
import { Icon } from "@pm/ui";
import { Banner, Sheet } from "@pm/ui";
import { navItems, SETTINGS_GROUPS, settingsNav, type NavItem, type SettingsItem } from "./nav";
import { startLive, useLive } from "@/data/live";
import { liveReady } from "./guardState";
import { helpUrl } from "@/lib/help";
import { ShiftPill } from "@/features/shift/ShiftSheets";
import { GoogleLinkSheet } from "@/features/auth/GoogleLinkSheet";
import { EndSessionSheet } from "@/features/queue/EndSessionSheet";
import { QueueRunner } from "@/features/queue/QueueRunner";

const COLLAPSE = "pm.navCollapsed";
const moduleName = (id: string) => POS_MODULES.find((m) => m[0] === id)?.[1] ?? id;

function Row({ it, collapsed, forceActive }: { it: NavItem; collapsed: boolean; forceActive?: boolean }) {
  return (
    <NavLink
      to={it.path}
      title={collapsed ? it.label : undefined}
      className={({ isActive }) =>
        `flex h-10 shrink-0 items-center gap-3 rounded-[10px] px-3 text-[15px] ${isActive || forceActive ? "bg-accent-soft font-semibold text-accent" : "text-ink hover:bg-fill"}`}
    >
      {({ isActive }) => (<><Icon name={it.icon} fill={isActive || forceActive} className={isActive || forceActive ? "text-accent" : "text-muted"} />{collapsed ? null : <span className="truncate">{it.label}</span>}</>)}
    </NavLink>
  );
}

/** One settings page. Compared by hand because Download data and Delete data share a path. */
function SettingsLink({ it, active, side }: { it: SettingsItem; active: boolean; side?: boolean }) {
  const red = it.danger;
  return side ? (
    <Link to={it.path} aria-current={active ? "page" : undefined} className={`flex min-h-12 items-center gap-3 px-3 text-[15px] ${red ? `text-danger ${active ? "bg-danger/10 font-semibold" : "hover:bg-fill"}` : active ? "bg-accent-soft font-semibold text-accent" : "hover:bg-fill"}`}>
      <span className={`grid size-7 shrink-0 place-items-center rounded-lg ${red ? active ? "bg-danger text-white" : "bg-danger/10" : active ? "bg-accent text-white" : "bg-fill text-muted"}`}><Icon name={it.icon} size={18} fill={active} /></span>
      <span className="truncate">{it.label}</span>
    </Link>
  ) : (
    <Link to={it.path} aria-current={active ? "page" : undefined} className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[15px] ${active ? `${red ? "bg-danger" : "bg-accent"} font-semibold text-white` : `bg-fill ${red ? "text-danger" : ""}`}`}>
      <Icon name={it.icon} size={18} fill={active} />{it.label}
    </Link>
  );
}

export function AppShell() {
  const { claims, license, matrix, now, branding, user, signOut, coachId } = useSession();
  const loc = useLocation();
  const [more, setMore] = useState(false);
  const [gLink, setGLink] = useState(false);
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(COLLAPSE) === "1"; } catch { return false; } });
  const items = useMemo(() => (claims ? navItems(claims, license, matrix, now) : []), [claims, license, matrix, now]);
  const liveTenant = useLive((s) => s.tenant);
  useEffect(() => { if (claims && user && import.meta.env.MODE !== "demo") startLive(claims.t, user.uid); }, [claims, user]);
  if (!claims) return null;
  // startLive runs in the effect above, after this render; pages need the venue before they read its data
  if (!liveReady(claims.t, liveTenant, import.meta.env.MODE === "demo")) return null;
  if (/^\/((pos|admin)\/*)?$/.test(loc.pathname)) {
    return items[0] ? <Navigate to={items[0].path} replace /> : <NoAccess />;
  }
  const manager = ["admin", "owner", "superadmin"].includes(claims.r);
  const soon = license ? expiringSoon(license, now, 7).filter((e) => !e.expired) : [];
  const current = items.find((i) => onPath(loc.pathname, i.path));
  const curMod = current ? TAB_MODULE[current.key] : null;
  const readonly = !!curMod && moduleState(license, curMod, now) === "readonly";
  const toggle = () => { setCollapsed((c) => { try { localStorage.setItem(COLLAPSE, c ? "0" : "1"); } catch { /* ignore */ } return !c; }); };
  const settingsItems = settingsNav(items, claims.r);
  const curSetting = settingsItems.find((i) => i.path === loc.pathname + loc.search) ?? settingsItems.find((i) => i.path === loc.pathname);
  const navRows: NavItem[] = [
    ...items.filter((i) => i.group !== "settings"),
    ...(settingsItems[0] ? [{ ...settingsItems[0], key: settingsItems[0].key, label: "Settings", icon: "settings", group: "settings" as const }] : []),
  ];
  const inSettings = !!curSetting;
  const helpHref = helpUrl((curSetting ?? current)?.key);
  const groups: [NavItem["group"], string | null][] = [["pos", null], ["admin", "Admin"], ["settings", null]];

  return (
    <div className="flex h-dvh overflow-hidden">
      <aside className={`hidden shrink-0 flex-col border-r border-line bg-page px-3 py-3 md:flex ${collapsed ? "w-[76px]" : "w-[248px]"}`}>
        <div className="mb-2 flex h-11 items-center gap-2 px-1">
          <button onClick={toggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title="Menu" className="grid size-11 place-items-center rounded-[10px] text-muted hover:bg-fill"><Icon name="menu" /></button>
          {collapsed ? null : <span className="truncate font-semibold">{branding.name ?? claims.t.toUpperCase()}</span>}
        </div>
        <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto [scrollbar-width:none]" aria-label="Main">
          {groups.map(([g, label]) => {
            const rows = navRows.filter((i) => i.group === g);
            if (!rows.length) return null;
            return (
              <div key={g} className="flex flex-col gap-0.5">
                {label && !collapsed ? <p className="px-3 pb-0.5 pt-3 text-[13px] text-muted">{label}</p> : label || g === "settings" ? <hr className="my-1.5 border-line" /> : null}
                {rows.map((it) => <Row key={it.key + it.group} it={it} collapsed={collapsed} forceActive={it.group === "settings" && inSettings} />)}
              </div>
            );
          })}
        </nav>
        <div className="mt-2 border-t border-line pt-2">
          {coachId ? <a href={`/${claims?.t}/coach`} title="Coach view" className="flex h-11 w-full items-center gap-3 rounded-[10px] px-3 text-muted hover:bg-fill"><Icon name="sports" />{collapsed ? null : <span className="truncate text-left text-[14px]">Coach view</span>}</a> : null}
          <button onClick={() => setGLink(true)} title="Google sign-in" className="flex h-11 w-full items-center gap-3 rounded-[10px] px-3 text-muted hover:bg-fill">
            <Icon name="link" />{collapsed ? null : <span className="truncate text-left text-[14px]">Google sign-in</span>}
          </button>
          <button onClick={() => void signOut()} title="Sign out" className="flex h-11 w-full items-center gap-3 rounded-[10px] px-3 text-muted hover:bg-fill">
            <Icon name="logout" />{collapsed ? null : <span className="truncate text-left text-[14px]">{user?.email?.split("@")[0]}, {roleName(claims.r)}</span>}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-line px-5">
          <h1 className="min-w-0 truncate text-[22px] font-semibold tracking-[-0.02em] sm:text-[length:var(--text-title)]">{curSetting ? <><span className="hidden sm:inline">Settings › </span>{curSetting.label}</> : current?.label ?? ""}</h1>
          <div className="flex shrink-0 items-center gap-2">
            {helpHref ? <a href={helpHref} target="_blank" rel="noopener noreferrer" aria-label="Help for this page" title="Help for this page" className="grid size-11 place-items-center rounded-full text-muted hover:bg-fill"><Icon name="help" /></a> : null}
            {items.some((i) => i.key === "pos" && i.level === "edit") ? <ShiftPill canOpen /> : null}
          </div>
        </header>
        <div className="no-print space-y-2 px-5 pt-3 empty:hidden">
          {license?.status === "suspended" ? <Banner kind="danger" icon="block">Your subscription is suspended. You can view and export data, but not add or change anything. Contact PickleManage to reactivate.</Banner> : null}
          {readonly && license?.status !== "suspended" ? <Banner kind="warn" icon="lock_clock">{moduleName(curMod!)} has expired. You can view and export this data until it's renewed.</Banner> : null}
          {manager && soon.length ? <Banner kind="warn" icon="event_upcoming">{soon.map((s) => `${moduleName(s.moduleId)} expires ${new Date(s.expiresAt).toLocaleDateString("en-PH", { month: "short", day: "numeric" })}`).join(", ")}. Renew to keep using it.</Banner> : null}
        </div>
        <main className={`relative min-h-0 flex-1 ${current?.key === "pos" ? "overflow-hidden" : "overflow-auto pb-20 md:pb-0"}`}>
          {inSettings && settingsItems.length > 1 ? (
            <div className="lg:flex lg:items-start">
              <nav aria-label="Settings" className="sticky top-0 hidden w-[236px] shrink-0 space-y-4 py-5 pl-5 lg:block">
                {SETTINGS_GROUPS.map((keys) => settingsItems.filter((i) => keys.includes(i.key))).filter((g) => g.length).map((g) => (
                  <div key={g[0]!.path} className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border bg-page">
                    {g.map((i) => <SettingsLink key={i.path} it={i} active={i === curSetting} side />)}
                  </div>
                ))}
              </nav>
              <nav aria-label="Settings" className="flex gap-2 overflow-x-auto px-5 pt-4 [scrollbar-width:none] lg:hidden">
                {settingsItems.map((i) => <SettingsLink key={i.path} it={i} active={i === curSetting} />)}
              </nav>
              <div className="min-w-0 flex-1"><Outlet /></div>
            </div>
          ) : <Outlet />}
          <QueueRunner />
          <EndSessionSheet />
        </main>
      </div>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-page/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {items.filter((i) => i.group === "pos").slice(0, items.length > 5 ? 4 : 5).map((it) => (
          <NavLink key={it.key} to={it.path} className={({ isActive }) => `flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${isActive ? "text-accent" : "text-muted"}`}>
            {({ isActive }) => (<><Icon name={it.icon} fill={isActive} /><span className="max-w-full truncate px-1">{it.label}</span></>)}
          </NavLink>
        ))}
        {items.length > 5 ? (
          <button onClick={() => setMore(true)} className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${items.filter((i) => i.group === "pos").slice(0, 4).some((i) => onPath(loc.pathname, i.path)) ? "text-muted" : "text-accent"}`}>
            <Icon name="more_horiz" /><span>More</span>
          </button>
        ) : null}
      </nav>
      <Sheet open={more} onClose={() => setMore(false)} title="Menu">
        <div className="space-y-4">
          {([["pos", "Front desk"], ["admin", "Admin"], ["settings", "Settings"]] as const).map(([g, label]) => {
            const rows: NavItem[] = g === "settings" ? settingsItems : items.filter((i) => i.group === g);
            return rows.length ? (
              <div key={g}>
                <p className="mb-1 text-[13px] text-muted">{label}</p>
                <div className="grid grid-cols-2 gap-1">
                  {rows.map((it) => (
                    <NavLink key={it.path} to={it.path} onClick={() => setMore(false)} className={({ isActive }) => `flex min-h-11 items-center gap-2.5 rounded-[10px] px-3 ${isActive && (g !== "settings" || it === curSetting) ? "bg-accent-soft font-semibold text-accent" : "bg-fill"}`}>
                      <Icon name={it.icon} size={20} />{it.label}
                    </NavLink>
                  ))}
                </div>
              </div>
            ) : null;
          })}
          {coachId ? <a href={`/${claims?.t}/coach`} className="flex min-h-11 w-full items-center gap-2.5 rounded-[10px] px-3 text-muted"><Icon name="sports" />Coach view</a> : null}
          <button onClick={() => { setMore(false); setGLink(true); }} className="flex min-h-11 w-full items-center gap-2.5 rounded-[10px] px-3 text-muted"><Icon name="link" />Google sign-in</button>
          <button onClick={() => void signOut()} className="flex min-h-11 w-full items-center gap-2.5 rounded-[10px] px-3 text-muted"><Icon name="logout" />Sign out</button>
        </div>
      </Sheet>
      <GoogleLinkSheet open={gLink} onClose={() => setGLink(false)} />
    </div>
  );
}

function NoAccess() {
  const { signOut } = useSession();
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="max-w-sm">
        <h1 className="text-[22px] font-semibold">No tabs for your role</h1>
        <p className="mt-2 text-muted">Ask your admin to give your role access in Settings, Permissions.</p>
        <button onClick={() => void signOut()} className="mt-5 font-semibold text-accent">Sign out</button>
      </div>
    </main>
  );
}

/** "/admin/a_invr" is not on "/admin/a_inv": match whole path segments. */
const onPath = (at: string, p: string) => at === p || at.startsWith(`${p}/`);
