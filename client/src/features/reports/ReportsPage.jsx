import { Download } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency } from '../../lib/format'
import { ToastBridge } from '../../lib/toast'
import { useRealtime } from '../../realtime/SocketProvider'

const REPORTS = [
  ['overall', 'Overall Sales'],
  ['gaming', 'Gaming Sales'],
  ['food-snack', 'Food & Snacks Sales'],
  ['beverage', 'Beverage Sales'],
  ['cigarette', 'Cigarette Sales'],
  ['expense', 'Expenses'],
  ['payment', 'Payment Collections'],
  ['outstanding', 'Outstanding'],
  ['closing', 'Day Closings'],
]

const PERIODS = [
  ['today', 'Today'],
  ['week', '7 Days'],
  ['month', 'Month'],
  ['year', 'Year'],
  ['custom', 'Custom'],
]

const CHART_CATEGORIES = [
  ['GAMING', 'Gaming', '#22c55e'],
  ['FOOD_SNACK', 'Food & Snacks', '#3b82f6'],
  ['BEVERAGE', 'Beverages', '#f59e0b'],
  ['CIGARETTE', 'Cigarettes', '#ef4444'],
]

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// Year view buckets sales by month (keys like "2026-11"), so name the months.
// Every other period is bucketed by business day (keys like "2026-12-15").
function trendLabel(dateKey, period) {
  if (period === 'year' && dateKey.length === 7) {
    return MONTH_LABELS[Number(dateKey.slice(5)) - 1] || dateKey
  }
  return dateKey.slice(5)
}

export default function ReportsPage() {
  const { revision } = useRealtime()
  const [period, setPeriod] = useState('month')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [ledger, setLedger] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [downloading, setDownloading] = useState('')

  useEffect(() => {
    if (period === 'custom' && (!from || !to)) return
    let active = true
    const params = new URLSearchParams({ period })
    if (period === 'custom') {
      params.set('from', from)
      params.set('to', to)
    }
    api.get(`/reports/ledger?${params}`)
      .then(({ data }) => {
        if (active) {
          setLedger(data.ledger)
          setError('')
        }
      })
      .catch((requestError) => {
        if (active) setError(getErrorMessage(requestError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [period, from, to, revision])

  const trend = useMemo(() => Object.entries(ledger?.salesByPeriod || {})
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([date, amount]) => ({ date, amount: Number(amount) })), [ledger])
  const maxTrend = Math.max(...trend.map((item) => item.amount), 1)
  // Points laid out on a 0-100 grid so the line chart scales with the container.
  const trendPoints = useMemo(() => trend.map((item, index) => ({
    ...item,
    x: trend.length === 1 ? 50 : 6 + (index / (trend.length - 1)) * 88,
    y: 92 - (item.amount / maxTrend) * 82,
  })), [trend, maxTrend])
  const trendLine = trendPoints.map((point) => `${point.x},${point.y}`).join(' ')
  const categories = ledger?.categoryTotals || {}
  const categoryTotal = Object.values(categories).reduce((sum, amount) => sum + Number(amount || 0), 0)
  const paymentTotals = ledger?.paymentTotals || {}
  const cash = Number(paymentTotals.CASH || 0)
  const upi = Number(paymentTotals.UPI || 0)
  const card = Number(paymentTotals.CREDIT_CARD || 0)
  const paymentTotal = cash + upi + card

  async function download(category) {
    setError('')
    setDownloading(category)
    try {
      const params = new URLSearchParams({ period })
      if (period === 'custom') {
        params.set('from', from)
        params.set('to', to)
      }
      const response = await api.get(`/reports/${category}/export?${params}`, { responseType: 'blob' })
      const filename = response.headers['content-disposition']?.match(/filename="([^"]+)"/)?.[1]
        || `cafe147-${category}.xlsx`
      const url = window.URL.createObjectURL(response.data)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setDownloading('')
    }
  }

  const metrics = [
    ['Total Sales', ledger?.totalSales, 'text-white'],
    ['Cash Collected', cash, 'text-emerald-400'],
    ['UPI Collected', upi, 'text-blue-400'],
    ['Card Collected', card, 'text-fuchsia-400'],
    ['Expenses', ledger?.totalExpenses, 'text-amber-400'],
    ['Operating Surplus', ledger?.operatingSurplus, 'text-emerald-400'],
    ['Outstanding', ledger?.outstanding, 'text-rose-400'],
  ]

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Owner Reports &amp; Exports</h1>
          <p className="mt-1 text-sm text-slate-400">
            Category revenue, Cash/UPI/Card collections, operating surplus, and formatted Excel workbooks
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {PERIODS.map(([key, label]) => (
              <button
                key={key}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                  period === key ? 'bg-emerald-500 text-slate-950' : 'border border-slate-700 bg-[#131820] text-slate-300'
                }`}
                onClick={() => setPeriod(key)}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
          {period === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input className="rounded-xl border border-slate-700 bg-[#131820] px-3 py-1.5 text-xs text-white" onChange={(e) => setFrom(e.target.value)} type="date" value={from} />
              <input className="rounded-xl border border-slate-700 bg-[#131820] px-3 py-1.5 text-xs text-white" onChange={(e) => setTo(e.target.value)} type="date" value={to} />
            </div>
          )}
        </div>
      </header>

      <ToastBridge error={error} />

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        {metrics.map(([label, amount, color]) => (
          <article key={label} className="rounded-2xl border border-slate-800 bg-[#131820] p-4">
            <p className="text-xs text-slate-400">{label}</p>
            <p className={`mt-1.5 truncate text-lg font-bold ${color}`}>
              {loading ? '…' : formatCurrency(amount || 0)}
            </p>
          </article>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
          <h2 className="mb-4 text-base font-semibold text-white">Sales Trend</h2>
          {trend.length === 0 ? (
            <p className="text-sm text-slate-400">No sales recorded in this period.</p>
          ) : (
            <>
              <div className="relative h-44 w-full border-b border-slate-800">
                <svg aria-hidden="true" className="absolute inset-0 size-full" preserveAspectRatio="none" viewBox="0 0 100 100">
                  <polyline
                    fill="none"
                    points={trendLine}
                    stroke="#34d399"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                {trendPoints.map((point) => (
                  <div
                    key={point.date}
                    className="group absolute -translate-x-1/2 -translate-y-1/2"
                    style={{ left: `${point.x}%`, top: `${point.y}%` }}
                  >
                    <span className="block size-2.5 rounded-full border-2 border-emerald-400 bg-[#0b0f15] transition-colors duration-150 group-hover:bg-emerald-400" />
                    <div className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0b0f15] px-2.5 py-1.5 text-center opacity-0 shadow-xl transition-opacity duration-150 group-hover:opacity-100">
                      <p className="text-[10px] font-medium text-slate-400">{point.date}</p>
                      <p className="mt-0.5 text-xs font-bold text-emerald-400">{formatCurrency(point.amount)}</p>
                      <span className="absolute left-1/2 top-full -mt-[5px] size-2 -translate-x-1/2 rotate-45 border-b border-r border-slate-700 bg-[#0b0f15]" />
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-between px-1 text-xs text-slate-400">
                {trend.map((item) => <span key={item.date}>{trendLabel(item.date, period)}</span>)}
              </div>
            </>
          )}
        </section>

        <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
          <h2 className="mb-4 text-base font-semibold text-white">Category &amp; Payment Split</h2>
          <div className="space-y-2.5">
            {CHART_CATEGORIES.map(([key, label, color]) => {
              const value = Number(categories[key] || 0)
              const pct = categoryTotal > 0 ? Math.round((value / categoryTotal) * 100) : 0
              return (
                <div key={key} className="space-y-1 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-300">{label}</span>
                    <span className="font-semibold text-white">{formatCurrency(value)} ({pct}%)</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: color }} />
                  </div>
                </div>
              )
            })}
          </div>
          <div className="mt-5 border-t border-slate-800 pt-4">
            <div className="mb-2 flex justify-between text-xs">
              <span className="text-emerald-400">Cash {formatCurrency(cash)}</span>
              <span className="text-blue-400">UPI {formatCurrency(upi)}</span>
              <span className="text-fuchsia-400">Card {formatCurrency(card)}</span>
            </div>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-800">
              {paymentTotal > 0 && (
                <>
                  <div className="bg-emerald-500" style={{ width: `${(cash / paymentTotal) * 100}%` }} />
                  <div className="bg-blue-500" style={{ width: `${(upi / paymentTotal) * 100}%` }} />
                  <div className="bg-fuchsia-500" style={{ width: `${(card / paymentTotal) * 100}%` }} />
                </>
              )}
            </div>
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
        <h2 className="mb-4 text-base font-semibold text-white">Download Reports</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {REPORTS.map(([key, label]) => (
            <div key={key} className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0b0f15] px-4 py-3">
              <span className="text-sm font-semibold text-white">{label}</span>
              <div className="flex items-center gap-1.5">
                <button
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-50"
                  disabled={Boolean(downloading)}
                  onClick={() => download(key)}
                  type="button"
                >
                  <Download size={13} />
                  {downloading === key ? '…' : 'Excel'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
