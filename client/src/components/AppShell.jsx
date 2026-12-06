import {
  Coffee,
  Gamepad2,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  QrCode,
  Receipt,
  Users,
  Wallet,
  FileSpreadsheet,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../features/auth/AuthContext'
import { getErrorMessage } from '../features/auth/api'

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/gaming', label: 'Gaming Lounge', icon: Gamepad2 },
  { to: '/orders', label: 'POS & Orders', icon: Coffee },
  { to: '/bills', label: 'Bills & Payments', icon: Receipt },
  { to: '/catalog', label: 'Catalog & Stock', icon: Package },
  { to: '/finance', label: 'Expenses & Closing', icon: Wallet },
  { to: '/reports', label: 'Reports', icon: FileSpreadsheet, adminOnly: true },
  { to: '/team', label: 'Team & Access', icon: Users, adminOnly: true },
]

export default function AppShell() {
  const { user, logout } = useAuth()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const visibleNav = NAV_ITEMS.filter((item) => !item.adminOnly || user?.role === 'ADMIN')

  async function handleLogout() {
    setError('')
    setSubmitting(true)
    try {
      await logout()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#f5f7fb] lg:grid lg:grid-cols-[260px_1fr]">
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col justify-between bg-slate-950 p-5 text-white transition-transform lg:static lg:w-auto lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="flex items-center justify-between pb-6">
            <Link className="flex items-center gap-3" onClick={() => setMobileOpen(false)} to="/">
              <div className="grid size-10 place-items-center rounded-xl bg-amber-400 font-black text-slate-950">147</div>
              <div>
                <p className="text-sm font-semibold tracking-wide text-white">CAFE 147</p>
                <p className="text-xs text-slate-400">Lounge & Cafe POS</p>
              </div>
            </Link>
            <button
              aria-label="Close navigation"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 lg:hidden"
              onClick={() => setMobileOpen(false)}
              type="button"
            >
              <X size={18} />
            </button>
          </div>

          <nav className="space-y-1">
            {visibleNav.map((item) => {
              const Icon = item.icon
              return (
                <NavLink
                  key={item.to}
                  end={item.end}
                  onClick={() => setMobileOpen(false)}
                  to={item.to}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                      isActive
                        ? 'bg-amber-400 text-slate-950 shadow-sm'
                        : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                    }`
                  }
                >
                  <Icon size={18} />
                  <span>{item.label}</span>
                </NavLink>
              )
            })}
          </nav>

          <div className="mt-6 border-t border-slate-800 pt-5">
            <Link
              className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5 text-sm font-medium text-amber-300 transition hover:bg-slate-900"
              target="_blank"
              to="/qr-order"
            >
              <QrCode size={18} />
              <span>Public QR Menu</span>
            </Link>
          </div>
        </div>

        <div className="border-t border-slate-800 pt-4">
          <div className="mb-3 px-1">
            <p className="truncate text-sm font-medium text-white">{user?.name}</p>
            <p className="text-xs text-slate-400">{user?.role === 'ADMIN' ? 'Administrator' : 'Staff'}</p>
          </div>
          <button
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-800 disabled:opacity-60"
            disabled={submitting}
            onClick={handleLogout}
            type="button"
          >
            <LogOut size={16} />
            <span>{submitting ? 'Signing out…' : 'Sign out'}</span>
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <button
          aria-label="Dismiss navigation overlay"
          className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
          type="button"
        />
      )}

      <div className="flex min-w-0 flex-col">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <div className="flex items-center gap-3">
            <button
              aria-label="Open navigation"
              className="rounded-lg border border-slate-200 p-2 text-slate-700"
              onClick={() => setMobileOpen(true)}
              type="button"
            >
              <Menu size={18} />
            </button>
            <span className="font-semibold text-slate-900">Cafe 147</span>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
            {user?.role}
          </span>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {error && (
            <p role="alert" className="mb-5 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </p>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  )
}
