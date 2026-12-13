import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./features/auth/AuthContext";
import { AuthProvider } from "./features/auth/AuthProvider";
import LoginPage from "./features/auth/LoginPage";
import ProtectedRoute from "./features/auth/ProtectedRoute";
import AppShell from "./components/AppShell";
import { canAccessPath, landingPath } from "./lib/permissions";
import { Toaster } from "./lib/toast";
import { SocketProvider } from "./realtime/SocketProvider";

const BillsPage = lazy(() => import("./features/bills/BillsPage"));
const CatalogPage = lazy(() => import("./features/catalog/CatalogPage"));
const DashboardPage = lazy(() => import("./features/dashboard/DashboardPage"));
const DayClosingPage = lazy(() => import("./features/finance/DayClosingPage"));
const FinancePage = lazy(() => import("./features/finance/FinancePage"));
const GamingPage = lazy(() => import("./features/gaming/GamingPage"));
const LiveOrdersPage = lazy(() => import("./features/orders/LiveOrdersPage"));
const OrdersPage = lazy(() => import("./features/orders/OrdersPage"));
const QrManagementPage = lazy(
  () => import("./features/orders/QrManagementPage"),
);
const QrOrderPage = lazy(() => import("./features/orders/QrOrderPage"));
const LedgerPage = lazy(() => import("./features/reports/LedgerPage"));
const ReportsPage = lazy(() => import("./features/reports/ReportsPage"));
const SettingsPage = lazy(() => import("./features/settings/SettingsPage"));
const TeamPage = lazy(() => import("./features/team/TeamPage"));
const AccountPage = lazy(() => import("./features/account/AccountPage"));

// Authenticated shell pages. Access per page is decided by staff position.
const STAFF_ROUTES = [
  { path: "/", index: true, element: <DashboardPage /> },
  { path: "/gaming", element: <GamingPage /> },
  { path: "/orders", element: <OrdersPage /> },
  { path: "/live-orders", element: <LiveOrdersPage /> },
  { path: "/qr-management", element: <QrManagementPage /> },
  { path: "/catalog", element: <CatalogPage /> },
  { path: "/bills", element: <BillsPage /> },
  { path: "/ledger", element: <LedgerPage /> },
  { path: "/finance", element: <FinancePage /> },
  { path: "/day-closing", element: <DayClosingPage /> },
  { path: "/reports", element: <ReportsPage /> },
  { path: "/team", element: <TeamPage /> },
  { path: "/settings", element: <SettingsPage /> },
  { path: "/account", element: <AccountPage /> },
];

function AppRoutes() {
  const { user, loading, error } = useAuth();

  if (loading) {
    return (
      <main className="app-page-surface grid min-h-screen place-items-center text-sm text-slate-400">
        Checking your session…
      </main>
    );
  }

  if (error) {
    return (
      <main className="app-page-surface grid min-h-screen place-items-center p-6">
        <div className="max-w-md rounded-2xl border border-rose-500/40 bg-[#131820] p-6 text-center shadow-lg">
          <h1 className="text-lg font-semibold text-white">
            Unable to reach Cafe 147
          </h1>
          <p className="mt-2 text-sm text-slate-400">{error}</p>
          <button
            className="mt-5 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950"
            onClick={() => window.location.reload()}
            type="button"
          >
            Try again
          </button>
        </div>
      </main>
    );
  }

  const landing = landingPath(user?.role);

  return (
    <Suspense
      fallback={
        <main className="app-page-surface grid min-h-screen place-items-center text-sm text-slate-400">
          Loading page…
        </main>
      }
    >
      <Routes>
        <Route
          path="/login"
          element={user ? <Navigate to={landing} replace /> : <LoginPage />}
        />
        <Route path="/qr-order" element={<QrOrderPage />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            {STAFF_ROUTES.map((route) => {
              const element = canAccessPath(user?.role, route.path) ? (
                route.element
              ) : (
                <Navigate to={landing} replace />
              );
              return route.index ? (
                <Route element={element} index key={route.path} />
              ) : (
                <Route
                  element={element}
                  key={route.path}
                  path={route.path.slice(1)}
                />
              );
            })}
          </Route>
        </Route>
        <Route path="*" element={<Navigate to={landing} replace />} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <SocketProvider>
          <AppRoutes />
          <Toaster />
        </SocketProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
