import { createBrowserRouter, Navigate, RouterProvider } from "react-router";
import { FullScreenMessage } from "@pm/ui";
import { Layout } from "./components/Layout";
import { startOwner, useOwner } from "./lib/owner";
import { ClientsPage } from "./pages/ClientsPage";
import { ClientPage } from "./pages/ClientPage";
import { PackagesPage } from "./pages/PackagesPage";
import { CatalogPage } from "./pages/CatalogPage";
import { ExpiringPage } from "./pages/ExpiringPage";
import { PaymentsPage } from "./pages/PaymentsPage";
import { SystemPage } from "./pages/SystemPage";
import { UsagePage } from "./pages/UsagePage";
import { NotOwner, SignIn } from "./pages/SignIn";

export const start = startOwner;

const router = createBrowserRouter([
  { path: "/", element: <Layout />, children: [
    { index: true, element: <Navigate to="/clients" replace /> },
    { path: "clients", element: <ClientsPage /> },
    { path: "clients/:id", element: <ClientPage /> },
    { path: "expiring", element: <ExpiringPage /> },
    { path: "payments", element: <PaymentsPage /> },
    { path: "packages", element: <PackagesPage /> },
    { path: "catalog", element: <CatalogPage /> },
    { path: "system", element: <SystemPage /> },
    { path: "usage", element: <UsagePage /> },
    { path: "*", element: <Navigate to="/clients" replace /> },
  ] },
]);

export function App() {
  const status = useOwner((s) => s.status);
  if (status === "loading") return <FullScreenMessage icon="hourglass_top" title="Opening the console" />;
  if (status === "signed-out") return <SignIn />;
  if (status === "not-owner") return <NotOwner />;
  return <RouterProvider router={router} />;
}
