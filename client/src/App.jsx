import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './features/auth/AuthContext'
import { AuthProvider } from './features/auth/AuthProvider'
import LoginPage from './features/auth/LoginPage'
import ProtectedRoute from './features/auth/ProtectedRoute'
import AppShell from './components/AppShell'
import BillsPage from './features/bills/BillsPage'
import CatalogPage from './features/catalog/CatalogPage'
import DashboardPage from './features/dashboard/DashboardPage'
import FinancePage from './features/finance/FinancePage'
import GamingPage from './features/gaming/GamingPage'
import OrdersPage from './features/orders/OrdersPage'
import QrOrderPage from './features/orders/QrOrderPage'
import TeamPage from './features/team/TeamPage'
import ReportsPage from './features/reports/ReportsPage'
import LedgerPage from './features/reports/LedgerPage'
import SettingsPage from './features/settings/SettingsPage'

function AppRoutes() {
  const { user, loading, error } = useAuth()

  if (loading) {
    return <main className="grid min-h-screen place-items-center text-sm text-slate-500">Checking your session…</main>
  }

  if (error) {
    return (
      <main className="grid min-h-screen place-items-center p-6">
        <div className="max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-semibold text-slate-900">Unable to reach Cafe 147</h1>
          <p className="mt-2 text-sm text-slate-600">{error}</p>
          <button className="mt-5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white" onClick={() => window.location.reload()}>
            Try again
          </button>
        </div>
      </main>
    )
  }

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route path="/qr-order" element={<QrOrderPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="gaming" element={<GamingPage />} />
          <Route path="orders" element={<OrdersPage />} />
          <Route path="bills" element={<BillsPage />} />
          <Route path="catalog" element={<CatalogPage />} />
          <Route path="finance" element={<FinancePage />} />
          <Route path="ledger" element={user?.role === 'ADMIN' ? <LedgerPage /> : <Navigate to="/" replace />} />
          <Route path="reports" element={user?.role === 'ADMIN' ? <ReportsPage /> : <Navigate to="/" replace />} />
          <Route path="settings" element={user?.role === 'ADMIN' ? <SettingsPage /> : <Navigate to="/" replace />} />
          <Route path="team" element={user?.role === 'ADMIN' ? <TeamPage /> : <Navigate to="/" replace />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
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
