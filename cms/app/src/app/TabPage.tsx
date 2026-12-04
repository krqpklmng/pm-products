import { lazy, Suspense } from "react";
import { useParams } from "react-router";
import { ComingSoon } from "@/features/placeholder/ComingSoon";
import { PosPage } from "@/features/pos/PosPage";
import { OrdersPage } from "@/features/orders/OrdersPage";
import { AccountsPage } from "@/features/accounts/AccountsPage";
import { OpenPlayPage } from "@/features/openplay/OpenPlayPage";
import { VouchersPage } from "@/features/vouchers/VouchersPage";
import { QueuePage } from "@/features/queue/QueuePage";
import { BookingsPage } from "@/features/bookings/BookingsPage";
import { InventoryPage } from "@/features/inventory/InventoryPage";
import { PosConsignPage } from "@/features/consignment/PosConsignPage";
import { useTabLevel } from "@/lib/useTab";
import type { TabKey } from "@pm/shared";

// Admin screens are split out so cashiers never download them.
const SchedulePage = lazy(() => import("@/features/schedule/SchedulePage"));
const ShiftsPage = lazy(() => import("@/features/admin/ShiftsPage"));
const GeneralPage = lazy(() => import("@/features/admin/GeneralPage"));
const MenuPage = lazy(() => import("@/features/admin/MenuPage"));
const StaffPage = lazy(() => import("@/features/admin/StaffPage"));
const PermissionsPage = lazy(() => import("@/features/admin/PermissionsPage"));
const AuditPage = lazy(() => import("@/features/admin/AuditPage"));
const MembershipPage = lazy(() => import("@/features/admin/MembershipPage"));
const LoyaltyPage = lazy(() => import("@/features/admin/LoyaltyPage"));
const PayrollPage = lazy(() => import("@/features/payroll/PayrollPage"));
const PayrollSettingsPage =lazy(() => import("@/features/payroll/PayrollSettingsPage"));
const OpenPlaySettingsPage = lazy(() => import("@/features/admin/OpenPlaySettingsPage"));
const ExpensesPage = lazy(() => import("@/features/expenses/ExpensesPage"));
const LedgerPage = lazy(() => import("@/features/ledger/LedgerPage"));
const CoachesPage = lazy(() => import("@/features/coaches/CoachesPage"));
const AdminConsignPage = lazy(() => import("@/features/consignment/AdminConsignPage"));
const DashboardPage = lazy(() => import("@/features/dashboard/DashboardPage"));
const AnalyticsPage = lazy(() => import("@/features/analytics/AnalyticsPage"));
const InvestorsPage = lazy(() => import("@/features/investors/InvestorsPage"));
const DataPage = lazy(() => import("@/features/data/DataPage"));

const PAGES: Partial<Record<TabKey, () => React.ReactNode>> = {
  pos: () => <PosPage />,
  ord: () => <OrdersPage />,
  a_ord: () => <OrdersPage admin />,
  sched: () => <SchedulePage />,
  a_shift: () => <ShiftsPage />,
  a_set: () => <GeneralPage />,
  a_menu: () => <MenuPage />,
  a_staff: () => <StaffPage />,
  a_perm: () => <PermissionsPage />,
  a_audit: () => <AuditPage />,
  acct: () => <AccountsPage />,
  a_acct: () => <AccountsPage admin />,
  a_mem: () => <MembershipPage />,
  a_loy: () => <LoyaltyPage />,
  a_pay: () => <PayrollPage />,
  a_payset: () => <PayrollSettingsPage />,
  op: () => <OpenPlayPage />,
  vc: () => <VouchersPage />,
  qu: () => <QueuePage />,
  bk: () => <BookingsPage />,
  inv: () => <InventoryPage tab="inv" />,
  a_inv: () => <InventoryPage tab="a_inv" />,
  cons: () => <PosConsignPage />,
  a_cons: () => <AdminConsignPage />,
  a_op: () => <OpenPlaySettingsPage />,
  a_exp: () => <ExpensesPage />,
  a_led: () => <LedgerPage />,
  a_coach: () => <CoachesPage />,
  a_dash: () => <DashboardPage />,
  a_an: () => <AnalyticsPage />,
  a_invr: () => <InvestorsPage />,
  a_data: () => <DataPage />,
};

export function TabPage() {
  const { tab = "" } = useParams();
  const level = useTabLevel(tab as TabKey);
  const page = PAGES[tab as TabKey];
  if (level === "hide") return <p className="p-6 text-muted">Your role can't open this page. Pick another tab.</p>;
  if (!page) return <ComingSoon />;
  return <Suspense fallback={<p className="p-6 text-muted">Loading…</p>}>{page()}</Suspense>;
}
