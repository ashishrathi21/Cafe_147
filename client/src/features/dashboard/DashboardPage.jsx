import { AlertTriangle, ArrowRight, Coffee, Gamepad2, Receipt, Wallet } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency, formatElapsed, formatPricingSnapshot } from '../../lib/format'

const CATEGORY_COLORS = ['#21c77a', '#f5a524', '#4b8cff', '#e16b58', '#8b7cf6']
const RING_CIRCUMFERENCE = 2 * Math.PI * 39
const shortCurrency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  notation: 'compact',
  maximumFractionDigits: 1,
})

function fetchOverview() {
  return api.get('/dashboard').then(({ data }) => data)
}

function DoughnutChart({ categories, total }) {
  const segments = categories.map((category, index) => {
    const segment = total > 0 ? (category.value / total) * RING_CIRCUMFERENCE : 0
    const offset = categories.slice(0, index)
      .reduce((sum, entry) => sum + (total > 0 ? (entry.value / total) * RING_CIRCUMFERENCE : 0), 0)
    return { ...category, segment, offset }
  })

  return (
    <div className="flex items-center gap-5">
      <div className="relative size-32 shrink-0">
        <svg aria-label={`Sales by category, total ${formatCurrency(total)}`} className="size-full -rotate-90" role="img" viewBox="0 0 100 100">
          <circle cx="50" cy="50" fill="none" r="39" stroke="#29313b" strokeWidth="13" />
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
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[10px] text-slate-500">Sales</span>
          <span className="text-sm font-bold text-slate-900">{shortCurrency.format(total)}</span>
        </div>
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        {categories.map((category) => (
          <div className="flex items-center justify-between gap-2 text-xs" key={category.label}>
            <span className="flex min-w-0 items-center gap-2 text-slate-500">
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: category.color }} />
              <span className="truncate">{category.label}</span>
            </span>
            <span className="font-semibold text-slate-800">{formatCurrency(category.value)}</span>
          </div>
        ))}
      </div>
    </div>
  )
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
    return <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>
  }

  const { activeSessions, pendingOrdersCount, unpaidBillsCount, unpaidBalance, lowStockProducts, todaySummary } = data
  const categoryData = [
    { label: 'Gaming', value: Number(todaySummary.gamingSales || 0), color: CATEGORY_COLORS[0] },
    { label: 'Food', value: Number(todaySummary.foodSales || 0), color: CATEGORY_COLORS[1] },
    { label: 'Beverages', value: Number(todaySummary.beverageSales || 0), color: CATEGORY_COLORS[2] },
    { label: 'Cigarettes', value: Number(todaySummary.cigaretteSales || 0), color: CATEGORY_COLORS[3] },
    { label: 'Other', value: Number(todaySummary.otherSales || 0), color: CATEGORY_COLORS[4] },
  ]
  const categoryTotal = categoryData.reduce((sum, category) => sum + category.value, 0)
  const cash = Number(todaySummary.cashCollected || 0)
  const upi = Number(todaySummary.upiCollected || 0)
  const card = Number(todaySummary.cardCollected || 0)
  const paymentTotal = cash + upi + card
  const salesTrend = Array.isArray(data.salesTrend) ? data.salesTrend : null
  const highestTrendValue = salesTrend ? Math.max(...salesTrend.map((day) => Number(day.total)), 0) : 0
  const metrics = [
    { label: 'Active tables', value: activeSessions.length, note: 'Sessions in progress', icon: Gamepad2, color: 'text-emerald-700' },
    { label: 'Open orders', value: pendingOrdersCount, note: 'Pending or preparing', icon: Coffee, color: 'text-amber-700' },
    { label: 'Sales today', value: formatCurrency(todaySummary.totalSales), note: todaySummary.businessDate, icon: Receipt, color: 'text-emerald-700' },
    { label: 'Cash collected', value: formatCurrency(cash), note: 'Successful payments', icon: Wallet, color: 'text-emerald-700' },
    { label: 'UPI collected', value: formatCurrency(upi), note: 'Successful payments', icon: Wallet, color: 'text-blue-700' },
    { label: 'Outstanding', value: formatCurrency(unpaidBalance), note: `${unpaidBillsCount} unpaid bill(s)`, icon: AlertTriangle, color: 'text-rose-700' },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Cafe 147 · Operations</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Overview</h1>
          <p className="mt-1 text-sm text-slate-500">Live lounge activity and business performance · {todaySummary.businessDate}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
            to="/gaming"
          >
            <Gamepad2 size={16} />
            Start session
          </Link>
          <Link
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-100"
            to="/orders"
          >
            <Coffee size={16} />
            Counter sale
          </Link>
        </div>
      </div>

      <section aria-label="Today's key metrics" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {metrics.map(({ label, value, note, icon: Icon, color }) => (
          <article className="rounded-xl border border-slate-200 bg-white p-4" key={label}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
              <Icon className={color} size={16} />
            </div>
            <p className="mt-3 truncate text-xl font-semibold text-slate-950">{value}</p>
            <p className="mt-1 truncate text-[11px] text-slate-500">{note}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <article className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Sales trend</h2>
              <p className="mt-1 text-xs text-slate-500">Last 7 business days · IST</p>
            </div>
            <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-[10px] font-medium text-slate-500">
              {salesTrend ? 'Sales by day' : 'Update server to load trend'}
            </span>
          </div>
          {salesTrend ? (
            <div className="relative h-48">
              <div className="pointer-events-none absolute inset-x-0 top-0 flex h-[156px] flex-col justify-between">
                {[0, 1, 2, 3].map((line) => <div className="border-t border-dashed border-slate-200" key={line} />)}
              </div>
              <div className="relative grid h-full grid-cols-7 gap-1">
                {salesTrend.map((day) => {
                  const amount = Number(day.total) || 0
                  const barHeight = highestTrendValue > 0 ? Math.max(4, (amount / highestTrendValue) * 124) : 4
                  const date = new Date(`${day.date}T00:00:00.000Z`)
                  const label = new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' }).format(date)
                  return (
                    <div className="flex h-full min-w-0 flex-col items-center justify-end" key={day.date}>
                      <span className="mb-1 h-4 truncate text-[9px] text-slate-500">
                        {amount > 0 ? shortCurrency.format(amount) : ''}
                      </span>
                      <div className="flex h-[124px] w-full items-end justify-center">
                        <div
                          aria-label={`${label}: ${formatCurrency(amount)}`}
                          className="w-5 rounded-t-sm bg-emerald-600 transition-all sm:w-8"
                          style={{
                            height: `${barHeight}px`,
                            opacity: amount > 0 ? 1 : 0.3,
                            background: amount > 0 ? 'linear-gradient(180deg, #27d184 0%, #159c60 100%)' : '#29313b',
                          }}
                        />
                      </div>
                      <span className="mt-2 text-[10px] font-medium text-slate-500">{label}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          ) : (
            <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              The dashboard API does not include sales history yet. Restart the server to enable this chart.
            </p>
          )}
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Category & payment split</h2>
            <p className="mt-1 text-xs text-slate-500">Sales categories and successful collections today</p>
          </div>
          <DoughnutChart categories={categoryData} total={categoryTotal} />
          <div className="mt-5 border-t border-slate-200 pt-4">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-600">Payment methods</span>
              <span className="font-semibold text-slate-900">{formatCurrency(paymentTotal)}</span>
            </div>
            <div aria-label="Payment method split" className="flex h-2.5 overflow-hidden rounded-full bg-slate-200">
              {paymentTotal > 0 && (
                <>
                  <div className="bg-emerald-600" style={{ width: `${(cash / paymentTotal) * 100}%` }} />
                  <div className="bg-blue-500" style={{ width: `${(upi / paymentTotal) * 100}%` }} />
                  <div className="bg-amber-400" style={{ width: `${(card / paymentTotal) * 100}%` }} />
                </>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-500">
              <span>Cash {formatCurrency(cash)}</span>
              <span>UPI {formatCurrency(upi)}</span>
              {card > 0 && <span>Historical card {formatCurrency(card)}</span>}
            </div>
          </div>
        </article>
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <article className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Active gaming sessions</h2>
              <p className="mt-1 text-xs text-slate-500">Tables currently in use</p>
            </div>
            <Link className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline" to="/gaming">
              Floor <ArrowRight size={14} />
            </Link>
          </div>
          {activeSessions.length === 0 ? (
            <p className="rounded-lg bg-slate-50 p-5 text-center text-sm text-slate-500">No active gaming sessions right now.</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {activeSessions.map((session) => (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3" key={session.id}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800">{session.gameType}</span>
                    <span className="font-mono text-xs font-semibold text-amber-700">{formatElapsed(session.startedAt, nowMs)}</span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-slate-900">{session.resourceLabel}</p>
                  <p className="mt-1 truncate text-[11px] text-slate-500">{session.players.map((player) => player.displayName).join(', ')}</p>
                  <p className="mt-2 text-[10px] text-slate-500">{formatPricingSnapshot(session)}</p>
                </div>
              ))}
            </div>
          )}
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <AlertTriangle className="text-amber-700" size={16} />
                Low stock alerts
              </h2>
              <p className="mt-1 text-xs text-slate-500">Items at or below reorder thresholds</p>
            </div>
            <Link className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline" to="/catalog">
              Stock <ArrowRight size={14} />
            </Link>
          </div>
          {lowStockProducts.length === 0 ? (
            <p className="rounded-lg bg-emerald-50 p-5 text-center text-sm text-emerald-800">All active items are above their low-stock thresholds.</p>
          ) : (
            <div className="space-y-2">
              {lowStockProducts.map((item) => (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5" key={item.id}>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{item.name}</p>
                    <p className="text-[10px] text-slate-500">{item.category?.name}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-semibold text-amber-800">
                    {item.stockQuantity} left
                  </span>
                </div>
              ))}
            </div>
          )}
        </article>
      </section>
    </div>
  )
}
