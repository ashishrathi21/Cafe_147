import { AlertTriangle, ArrowRight, Coffee, Gamepad2, Receipt, Wallet } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency, formatElapsed, formatPricingSnapshot } from '../../lib/format'

function fetchOverview() {
  return api.get('/dashboard').then(({ data }) => data)
}

export default function DashboardPage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [nowMs, setNowMs] = useState(0)

  useEffect(() => {
    let active = true
    const refresh = () => {
      fetchOverview()
        .then((overview) => {
          if (!active) return
          setData(overview)
          setError('')
        })
        .catch((requestError) => {
          if (active) setError(getErrorMessage(requestError))
        })
        .finally(() => {
          if (active) setLoading(false)
        })
    }
    refresh()
    const ticker = setInterval(() => setNowMs(Date.now()), 1000)
    const poller = setInterval(refresh, 30000)
    return () => {
      active = false
      clearInterval(ticker)
      clearInterval(poller)
    }
  }, [])

  if (loading) {
    return <p className="text-sm text-slate-500">Loading lounge overview…</p>
  }

  if (error) {
    return <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>
  }

  const { activeSessions, pendingOrdersCount, unpaidBillsCount, unpaidBalance, lowStockProducts, todaySummary } = data
  const totalCollectedToday = Number(todaySummary.cashCollected) + Number(todaySummary.upiCollected) + Number(todaySummary.cardCollected || 0)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950">Lounge Overview</h1>
          <p className="text-sm text-slate-500">Live operational snapshot for {todaySummary.businessDate}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            to="/gaming"
          >
            <Gamepad2 size={16} />
            Start Gaming Session
          </Link>
          <Link
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            to="/orders"
          >
            <Coffee size={16} />
            New Counter Sale
          </Link>
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Active Tables</span>
            <Gamepad2 size={18} className="text-amber-600" />
          </div>
          <p className="mt-3 text-3xl font-semibold text-slate-950">{activeSessions.length}</p>
          <p className="mt-1 text-xs text-slate-500">Live running gaming sessions</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Open Orders</span>
            <Coffee size={18} className="text-sky-600" />
          </div>
          <p className="mt-3 text-3xl font-semibold text-slate-950">{pendingOrdersCount}</p>
          <p className="mt-1 text-xs text-slate-500">Pending or preparing in kitchen</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Unpaid Bills</span>
            <Receipt size={18} className="text-rose-600" />
          </div>
          <p className="mt-3 text-3xl font-semibold text-slate-950">{formatCurrency(unpaidBalance)}</p>
          <p className="mt-1 text-xs text-slate-500">{unpaidBillsCount} open bill(s) awaiting payment</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Collected Today</span>
            <Wallet size={18} className="text-emerald-600" />
          </div>
          <p className="mt-3 text-3xl font-semibold text-slate-950">{formatCurrency(totalCollectedToday)}</p>
          <p className="mt-1 text-xs text-slate-500">
            Cash {formatCurrency(todaySummary.cashCollected)} · UPI {formatCurrency(todaySummary.upiCollected)} · Card {formatCurrency(todaySummary.cardCollected || 0)}
          </p>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Active Gaming Sessions</h2>
            <Link className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline" to="/gaming">
              Manage all <ArrowRight size={14} />
            </Link>
          </div>
          {activeSessions.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
              No active gaming sessions right now.
            </p>
          ) : (
            <div className="space-y-3">
              {activeSessions.map((session) => (
                <div
                  key={session.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-slate-950 px-2 py-0.5 text-xs font-semibold text-amber-300">
                        {session.gameType}
                      </span>
                      <span className="font-semibold text-slate-900">{session.resourceLabel}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Players: {session.players.map((p) => p.displayName).join(', ')}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-sm font-semibold text-slate-900">
                      {formatElapsed(session.startedAt, nowMs)}
                    </p>
                    <p className="text-xs text-slate-500">{formatPricingSnapshot(session)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <AlertTriangle size={17} className="text-amber-600" />
              Low Stock Alerts
            </h2>
            <Link className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline" to="/catalog">
              Restock <ArrowRight size={14} />
            </Link>
          </div>
          {lowStockProducts.length === 0 ? (
            <p className="rounded-xl bg-emerald-50 p-6 text-center text-sm text-emerald-800">
              All active inventory items are above their low-stock thresholds.
            </p>
          ) : (
            <div className="space-y-2.5">
              {lowStockProducts.map((item) => (
                <div key={item.id} className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/50 px-4 py-2.5">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{item.name}</p>
                    <p className="text-xs text-slate-500">{item.category?.name}</p>
                  </div>
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                    {item.stockQuantity} left
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
