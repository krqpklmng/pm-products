import { createBrowserRouter, Navigate, Outlet } from "react-router";
import { LoginPage } from "@/features/auth/LoginPage";
import { TabPage } from "./TabPage";
import { PublicBookPage } from "@/features/public/PublicPlaceholder";
import { DisplayPage } from "@/features/display/DisplayPage";
import { JoinPage } from "@/features/public/JoinPage";
import { CoachRoute } from "@/features/coach/CoachRoute";
import { FullScreenMessage } from "@pm/ui";
import { useSession } from "@/stores/session";
import { AppShell } from "./AppShell";
import { DeviceGate } from "@/features/devices/DeviceGate";
import { guardState } from "./guardState";

function RequireStaff() {
  const s = useSession();
  const g = guardState(s);
  if (g === "loading") return <FullScreenMessage icon="hourglass_top" title="Opening PickleManage" />;
  if (g === "signed-out") return <Navigate to="/login" replace />;
  if (g === "ready" && s.claims?.r === "coach") return <Navigate to={`/${s.claims.t}/coach`} replace />;
  if (g === "owner") return <FullScreenMessage icon="admin_panel_settings" title="Use the Licensing Console">This account manages clients. Open the Licensing Console to continue.</FullScreenMessage>;
  if (g === "no-claims")
    return (
      <FullScreenMessage icon="person_alert" title="Account not activated for V2">
        Your login works, but it hasn't been set up for the new app yet. Ask the venue owner to activate it, or keep using V1.
        <button onClick={() => void s.signOut()} className="mt-5 block w-full font-semibold text-accent">Sign out</button>
      </FullScreenMessage>
    );
  return <Outlet />;
}

function RedirectIfSignedIn() {
  const s = useSession();
  return guardState(s) === "ready" ? <Navigate to="/" replace /> : <Outlet />;
}

export const router = createBrowserRouter([
  { element: <RedirectIfSignedIn />, children: [
    { path: "/login", element: <LoginPage /> },
    { path: "/:tenant/login", element: <LoginPage /> },
  ] },
  { path: "/:tenant/book", element: <PublicBookPage /> },
  { path: "/:tenant/display", element: <DisplayPage /> },
  { path: "/:tenant/join", element: <JoinPage /> },
  // coach phones: outside DeviceGate (no device approval, no device slot)
  { path: "/:tenant/coach", element: <CoachRoute /> },
  { element: <RequireStaff />, children: [{ element: <DeviceGate />, children: [
    { path: "/", element: <AppShell />, children: [
      { path: "pos/:tab", element: <TabPage /> },
      { path: "admin/:tab", element: <TabPage /> },
      { path: "pos", element: null },
      { path: "admin", element: null },
    ] },
  ] }] },
  { path: "*", element: <Navigate to="/" replace /> },
]);
