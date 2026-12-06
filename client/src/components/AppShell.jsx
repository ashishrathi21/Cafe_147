import {
  CalendarDays,
  CalendarCheck,
  Coffee,
  Gamepad2,
  LogOut,
  Menu,
  QrCode,
  Receipt,
  Settings,
  Users,
  Wallet,
  FileSpreadsheet,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../features/auth/AuthContext'
import { api, getErrorMessage } from '../features/auth/api'
import { formatCurrency } from '../lib/format'

const NAV_ITEMS = [
  { to: '/gaming', label: 'Floor', icon: Gamepad2 },
  { to: '/orders', label: 'Counter', icon: Coffee },
  { to: '/bills', label: 'Tabs', icon: Receipt, badge: 'unpaidBillsCount' },
  { to: '/ledger', label: 'Ledger', icon: FileSpreadsheet, adminOnly: true },
  { to: '/finance', label: 'Expenses', icon: Wallet, excludeHash: '#day-closing', end: true },
  { to: '/finance#day-closing', label: 'Day Close', icon: CalendarCheck, hash: '#day-closing', end: true },
  { to: '/reports', label: 'Reports', icon: FileSpreadsheet, adminOnly: true },
  { to: '/settings', label: 'Settings', icon: Settings, adminOnly: true },
]

export default function AppShell() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [overview, setOverview] = useState(null)
  const [overviewError, setOverviewError] = useState('')

  const visibleNav = NAV_ITEMS.filter((item) => !item.adminOnly || user?.role === 'ADMIN')
  const businessDateLabel = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(new Date())

  useEffect(() => {
    let active = true
    async function refreshOverview() {
      try {
        const { data } = await api.get('/dashboard')
        if (active) {
          setOverview(data)
          setOverviewError('')
        }
      } catch (requestError) {
        if (active) setOverviewError(getErrorMessage(requestError))
      }
    }

    refreshOverview()
    const timer = setInterval(refreshOverview, 30_000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [])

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
    <div className="min-h-screen bg-slate-50 lg:grid lg:grid-cols-[132px_minmax(0,1fr)]">
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[220px] flex-col justify-between border-r border-slate-200 bg-slate-950 px-3 py-3 text-white transition-transform lg:static lg:w-auto lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <Link className="flex items-center gap-2.5" onClick={() => setMobileOpen(false)} to="/">
              <div className="grid size-7 shrink-0 place-items-center rounded-md border border-emerald-700 bg-emerald-50 text-[10px] font-black text-emerald-800">147</div>
              <div className="min-w-0">
                <p className="truncate text-[11px] font-semibold text-slate-900">Cafe 147</p>
                <p className="truncate text-[9px] text-slate-500">Lounge & POS</p>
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

          <nav aria-label="Main navigation" className="mt-3 space-y-1">
            {visibleNav.map((item) => {
              const Icon = item.icon
              return (
                <NavLink
                  key={item.to}
                  end={item.end}
                  onClick={() => setMobileOpen(false)}
                  to={item.to}
                  className={({ isActive }) => {
                    const active = item.hash
                      ? location.hash === item.hash
                      : isActive && (!item.excludeHash || location.hash !== item.excludeHash)
                    return `flex items-center justify-between rounded-md border px-2 py-2 text-[10px] font-medium transition ${
                      active
                        ? 'border-emerald-700 bg-emerald-950/60 text-emerald-500'
                        : 'border-transparent text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                    }`
                  }}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Icon size={13} className="shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge && overview?.[item.badge] > 0 && (
                    <span className="min-w-4 rounded-full bg-amber-100 px-1 py-0.5 text-center text-[9px] font-bold text-amber-800">
                      {overview[item.badge]}
                    </span>
                  )}
                </NavLink>
              )
            })}
          </nav>

          <div className="mt-3 border-t border-slate-200 pt-3">
            <Link
              className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-100 px-2 py-2 text-[10px] font-medium text-slate-700 transition hover:bg-slate-800"
              target="_blank"
              to="/qr-order"
            >
              <QrCode size={13} />
              <span>Public QR Menu</span>
            </Link>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-3">
          <p className="mb-2 px-1 text-[8px] text-slate-500">Business day · Asia/Kolkata</p>
          <div className="mb-2 flex items-center gap-2 px-1">
            <div className="grid size-6 shrink-0 place-items-center rounded-full bg-slate-800 text-[10px] font-bold text-slate-100">
              {user?.name?.slice(0, 1)?.toUpperCase() || 'S'}
            </div>
            <div className="min-w-0">
              <p className="truncate text-[9px] font-semibold text-slate-900">{user?.name}</p>
              <p className="truncate text-[8px] text-slate-500">{user?.role === 'ADMIN' ? 'Administrator' : 'Staff'}</p>
            </div>
          </div>
          <button
            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-slate-100 px-2 py-1.5 text-[9px] font-medium text-slate-600 transition hover:bg-slate-800 hover:text-slate-100 disabled:opacity-60"
            disabled={submitting}
            onClick={handleLogout}
            type="button"
          >
            <LogOut size={12} />
            <span>{submitting ? 'Signing out…' : 'Sign out'}</span>
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <button
          aria-label="Dismiss navigation overlay"
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setMobileOpen(false)}
          type="button"
        />
      )}

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-20 flex min-h-10 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-3 py-1.5 backdrop-blur sm:px-4">
          <div className="flex min-w-0 items-center gap-3">
            <button
              aria-label="Open navigation"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 lg:hidden"
              onClick={() => setMobileOpen(true)}
              type="button"
            >
              <Menu size={18} />
            </button>
            <div className="flex items-center gap-1.5 text-[10px] font-medium text-slate-600">
              <CalendarDays size={12} className="text-emerald-700" />
              <span>{businessDateLabel}</span>
            </div>
            <span className="hidden h-3 border-l border-slate-200 sm:block" />
            <div className="hidden items-center gap-1.5 text-[9px] text-slate-500 sm:flex">
              <Users size={12} />
              <span>Staff: <strong className="font-semibold text-slate-800">{user?.name}</strong></span>
            </div>
          </div>
          <Link
            className={`shrink-0 rounded-full border px-2.5 py-1 text-[9px] font-semibold ${
              Number(overview?.unpaidBalance) > 0
                ? 'border-rose-200 bg-rose-50 text-rose-700'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
            title={overviewError || `Unpaid bills: ${overview?.unpaidBillsCount ?? 'loading'}`}
            to="/bills"
          >
            Outstanding: {overview ? formatCurrency(overview.unpaidBalance) : '—'}
          </Link>
        </header>

        <main className="w-full flex-1 px-3 py-3 sm:px-4 sm:py-4">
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
