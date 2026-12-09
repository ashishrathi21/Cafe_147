import { AlertTriangle, ArrowRight, Coffee, Gamepad2, Receipt, Wallet } from 'lucide-react'
import { memo, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, getErrorMessage } from '../auth/api'
import { estimateSessionCharge, formatCurrency, formatElapsed } from '../../lib/format'
import { useVisibleNowMs } from '../../hooks/useVisibleNowMs'

const CATEGORY_COLORS = ['#047857', '#1d4ed8', '#0f766e', '#b45309', '#dc2626']
const RING_CIRCUMFERENCE = 2 * Math.PI * 39

const DoughnutChart = memo(function DoughnutChart({ categories, total }) {
  const segments = categories.map((category, index) => {
    const segment = total > 0 ? (category.value / total) * RING_CIRCUMFERENCE : 0
    const offset = categories.slice(0, index)
      .reduce((sum, entry) => sum + (total > 0 ? (entry.value / total) * RING_CIRCUMFERENCE : 0), 0)
    return { ...category, segment, offset }
  })

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div className="relative size-36 shrink-0">
        <svg aria-label={`Sales by category, total ${formatCurrency(total)}`} className="size-full -rotate-90" role="img" viewBox="0 0 100 100">
          <circle cx="50" cy="50" fill="none" r="39" stroke="#e5e7eb" strokeWidth="13" />
          {segments.map((category) => (
            <circle
              key={category.label}
              cx="50"
              cy="50"
              fill="none"
              r="39"
              stroke={category.color}
              strokeDasharray={`${category.segment} ${RING_CIRCUMFERENCE - category.segment}`}
              strokeDashoffset={-category.offset}
              strokeWidth="13"
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xs text-slate-400">Sales</span>
          <span className="text-sm font-bold text-white">{formatCurrency(total)}</span>
        </div>
      </div>
      <div className="w-full min-w-0 flex-1 space-y-2.5">
        {categories.map((category) => (
          <div className="flex items-center justify-between gap-2 text-sm" key={category.label}>
            <span className="flex min-w-0 items-center gap-2 text-slate-300">
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: category.color }} />
              <span className="truncate">{category.label}</span>
            </span>
            <span className="font-semibold text-white">{formatCurrency(category.value)}</span>
          </div>
        ))}
      </div>
    </div>
  )
})

const ActiveSessionMetrics = memo(function ActiveSessionMetrics({ session }) {
  const nowMs = useVisibleNowMs()
  return (
    <div className="text-right">
      <p className="font-mono text-sm font-semibold text-white">{formatElapsed(session.startedAt, nowMs)}</p>
      <p className="text-sm font-semibold text-emerald-400">
        Est. {formatCurrency(estimateSessionCharge(session, nowMs))}
      </p>
    </div>
  )
})

export default function DashboardPage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      api.get('/dashboard')
        .then(({ data: overview }) => {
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
    const handleVisibilityChange = () => {
        if (document.visibilityState === 'visible') refresh()
    }

    refresh()
    const poller = setInterval(refresh, 30_000)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      active = false
      clearInterval(poller)
        document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  if (loading) {
    return <p className="text-sm text-slate-400">Loading lounge overview…</p>
  }

  if (error) {
    return (
      <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
        {error}
      </p>
    )
  }

  const { activeSessions, pendingOrdersCount, unpaidBillsCount, unpaidBalance, lowStockProducts, todaySummary, salesTrend = [] } = data
  const totalCollectedToday = Number(todaySummary.cashCollected) + Number(todaySummary.upiCollected) + Number(todaySummary.cardCollected || 0)
  const maxTrend = Math.max(...salesTrend.map((d) => Number(d.total || 0)), 1)
  const categories = [
    { label: 'Gaming', value: Number(todaySummary.gamingSales || 0), color: CATEGORY_COLORS[0] },
    { label: 'Food', value: Number(todaySummary.foodSales || 0), color: CATEGORY_COLORS[1] },
    { label: 'Beverages', value: Number(todaySummary.beverageSales || 0), color: CATEGORY_COLORS[2] },
    { label: 'Snacks', value: Number(todaySummary.snackSales || 0), color: CATEGORY_COLORS[3] },
    { label: 'Cigarettes', value: Number(todaySummary.cigaretteSales || 0), color: CATEGORY_COLORS[4] },
  ]

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Lounge Dashboard</h1>
          <p className="mt-1 text-sm text-slate-400">Live operational overview for business date {todaySummary.businessDate}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
            to="/gaming"
          >
            <Gamepad2 size={18} />
            Start Gaming Session
          </Link>
          <Link
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#131820] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-slate-800"
            to="/orders"
          >
            <Coffee size={18} />
            Counter POS
          </Link>
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-2xl border border-slate-800 bg-[#131820] p-5">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-semibold uppercase tracking-wider">Active Tables</span>
            <Gamepad2 size={20} className="text-emerald-400" />
          </div>
          <p className="mt-3 text-3xl font-bold text-white">{activeSessions.length}</p>
          <p className="mt-1 text-sm text-slate-400">Live running sessions</p>
        </article>

        <article className="rounded-2xl border border-slate-800 bg-[#131820] p-5">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-semibold uppercase tracking-wider">Pending Orders</span>
            <Coffee size={20} className="text-amber-400" />
          </div>
          <p className="mt-3 text-3xl font-bold text-white">{pendingOrdersCount}</p>
          <p className="mt-1 text-sm text-slate-400">Waiting in kitchen queue</p>
        </article>

        <article className="rounded-2xl border border-slate-800 bg-[#131820] p-5">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-semibold uppercase tracking-wider">Unpaid Tabs</span>
            <Receipt size={20} className="text-rose-400" />
          </div>
          <p className="mt-3 text-3xl font-bold text-rose-400">{formatCurrency(unpaidBalance)}</p>
          <p className="mt-1 text-sm text-slate-400">{unpaidBillsCount} open tab(s) awaiting settlement</p>
        </article>

        <article className="rounded-2xl border border-slate-800 bg-[#131820] p-5">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-semibold uppercase tracking-wider">Collected Today</span>
            <Wallet size={20} className="text-emerald-400" />
          </div>
          <p className="mt-3 text-3xl font-bold text-emerald-400">{formatCurrency(totalCollectedToday)}</p>
          <p className="mt-1 text-xs text-slate-400">
            Cash {formatCurrency(todaySummary.cashCollected)} · UPI {formatCurrency(todaySummary.upiCollected)} · Card {formatCurrency(todaySummary.cardCollected || 0)}
          </p>
        </article>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">7-Day Revenue Trend</h2>
            <span className="text-xs text-slate-400">IST Business Days</span>
          </div>
          <div className="flex h-44 items-end gap-3 border-b border-slate-800 pb-2">
            {salesTrend.map((day) => {
              const value = Number(day.total || 0)
              return (
                <div key={day.date} className="flex h-full flex-1 flex-col items-center justify-end gap-2" title={`${day.date}: ${formatCurrency(value)}`}>
                  <div
                    className="w-full max-w-10 rounded-t-lg bg-emerald-500/80 transition hover:bg-emerald-400"
                    style={{ height: `${Math.max(6, (value / maxTrend) * 120)}px` }}
                  />
                  <span className="text-xs text-slate-400">{day.date.slice(5)}</span>
                </div>
              )
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
          <h2 className="mb-4 text-base font-semibold text-white">Today&apos;s Sales Breakdown</h2>
          <DoughnutChart categories={categories} total={Number(todaySummary.totalSales || 0)} />
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Active Gaming Sessions</h2>
            <Link className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-400 hover:underline" to="/gaming">
              Open Floor <ArrowRight size={15} />
            </Link>
          </div>
          {activeSessions.length === 0 ? (
            <p className="rounded-xl border border-slate-800 bg-[#0b0f15] p-6 text-center text-sm text-slate-400">
              No active gaming sessions right now.
            </p>
          ) : (
            <div className="space-y-3">
              {activeSessions.map((session) => (
                <div key={session.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0b0f15] px-4 py-3.5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                        {session.gameType}
                      </span>
                      <span className="font-semibold text-white">{session.resourceLabel}</span>
                      {session.packageNameSnapshot && (
                        <span className="text-xs text-slate-400">· {session.packageNameSnapshot}</span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-slate-400">
                      {session.players.map((p) => p.displayName).join(', ')}
                    </p>
                  </div>
                  <ActiveSessionMetrics session={session} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <AlertTriangle size={18} className="text-amber-400" />
              Low Stock Alerts
            </h2>
            <Link className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-400 hover:underline" to="/inventory">
              Inventory <ArrowRight size={15} />
            </Link>
          </div>
          {lowStockProducts.length === 0 ? (
            <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-center text-sm text-emerald-300">
              All tracked inventory items are above their low-stock thresholds.
            </p>
          ) : (
            <div className="space-y-2.5">
              {lowStockProducts.map((item) => (
                <div key={item.id} className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-white">{item.name}</p>
                    <p className="text-xs text-slate-400">{item.category?.name}</p>
                  </div>
                  <span className="rounded-full bg-amber-500/20 px-3 py-1 text-xs font-semibold text-amber-300">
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
