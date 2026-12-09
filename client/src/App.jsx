import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './features/auth/AuthContext'
import { AuthProvider } from './features/auth/AuthProvider'
import LoginPage from './features/auth/LoginPage'
import ProtectedRoute from './features/auth/ProtectedRoute'
import AppShell from './components/AppShell'

const BillsPage = lazy(() => import('./features/bills/BillsPage'))
const CatalogPage = lazy(() => import('./features/catalog/CatalogPage'))
const InventoryPage = lazy(() => import('./features/catalog/InventoryPage'))
const DashboardPage = lazy(() => import('./features/dashboard/DashboardPage'))
const DayClosingPage = lazy(() => import('./features/finance/DayClosingPage'))
const FinancePage = lazy(() => import('./features/finance/FinancePage'))
const GamingPage = lazy(() => import('./features/gaming/GamingPage'))
const OrdersPage = lazy(() => import('./features/orders/OrdersPage'))
const QrManagementPage = lazy(() => import('./features/orders/QrManagementPage'))
const QrOrderPage = lazy(() => import('./features/orders/QrOrderPage'))
const LedgerPage = lazy(() => import('./features/reports/LedgerPage'))
const ReportsPage = lazy(() => import('./features/reports/ReportsPage'))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'))
const TeamPage = lazy(() => import('./features/team/TeamPage'))

function AppRoutes() {
  const { user, loading, error } = useAuth()

  if (loading) {
    return (
      <main className="app-page-surface grid min-h-screen place-items-center text-sm text-slate-400">
        Checking your session…
      </main>
    )
  }

  if (error) {
    return (
      <main className="app-page-surface grid min-h-screen place-items-center p-6">
        <div className="max-w-md rounded-2xl border border-rose-500/40 bg-[#131820] p-6 text-center shadow-lg">
          <h1 className="text-lg font-semibold text-white">Unable to reach Cafe 147</h1>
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
    )
  }

  return (
    <Suspense fallback={<main className="app-page-surface grid min-h-screen place-items-center text-sm text-slate-400">Loading page…</main>}>
      <Routes>
        <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
        <Route path="/qr-order" element={<QrOrderPage />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="gaming" element={<GamingPage />} />
            <Route path="orders" element={<OrdersPage />} />
            <Route path="qr-management" element={<QrManagementPage />} />
            <Route path="bills" element={<BillsPage />} />
            <Route path="ledger" element={user?.role === 'ADMIN' ? <LedgerPage /> : <Navigate to="/" replace />} />
            <Route path="catalog" element={user?.role === 'ADMIN' ? <CatalogPage /> : <Navigate to="/" replace />} />
            <Route path="inventory" element={<InventoryPage />} />
            <Route path="finance" element={<FinancePage />} />
            <Route path="day-closing" element={<DayClosingPage />} />
            <Route path="reports" element={user?.role === 'ADMIN' ? <ReportsPage /> : <Navigate to="/" replace />} />
            <Route path="team" element={user?.role === 'ADMIN' ? <TeamPage /> : <Navigate to="/" replace />} />
            <Route path="settings" element={user?.role === 'ADMIN' ? <SettingsPage /> : <Navigate to="/" replace />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  )
}
