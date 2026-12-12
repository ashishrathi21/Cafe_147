import { Download } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency } from '../../lib/format'

const REPORTS = [
  ['overall', 'Overall Sales'],
  ['gaming', 'Gaming Sales'],
  ['food', 'Food Sales'],
  ['beverage', 'Beverage Sales'],
  ['snack', 'Snacks Sales'],
  ['cigarette', 'Cigarette Sales'],
  ['expense', 'Expenses'],
  ['payment', 'Payment Collections'],
  ['outstanding', 'Outstanding'],
  ['closing', 'Day Closings'],
]

const PERIODS = [
  ['today', 'Today'],
  ['week', 'Week'],
  ['month', 'Month'],
  ['year', 'Year'],
  ['custom', 'Custom'],
]

const CHART_CATEGORIES = [
  ['GAMING', 'Gaming', '#22c55e'],
  ['FOOD', 'Food', '#3b82f6'],
  ['BEVERAGE', 'Beverages', '#a855f7'],
  ['SNACK', 'Snacks', '#f59e0b'],
  ['CIGARETTE', 'Cigarettes', '#ef4444'],
]

export default function ReportsPage() {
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
  }, [period, from, to])

  const trend = useMemo(() => Object.entries(ledger?.salesByPeriod || {})
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([date, amount]) => ({ date, amount: Number(amount) })), [ledger])
  const maxTrend = Math.max(...trend.map((item) => item.amount), 1)
  const categories = ledger?.categoryTotals || {}
  const categoryTotal = Object.values(categories).reduce((sum, amount) => sum + Number(amount || 0), 0)
  const paymentTotals = ledger?.paymentTotals || {}
  const cash = Number(paymentTotals.CASH || 0)
  const upi = Number(paymentTotals.UPI || 0)
  const card = Number(paymentTotals.CREDIT_CARD || 0)
  const paymentTotal = cash + upi + card

  async function download(category, format) {
    setError('')
    setDownloading(`${category}-${format}`)
    try {
      const params = new URLSearchParams({ period, format })
      if (period === 'custom') {
        params.set('from', from)
        params.set('to', to)
      }
      const response = await api.get(`/reports/${category}/export?${params}`, { responseType: 'blob' })
      const filename = response.headers['content-disposition']?.match(/filename="([^"]+)"/)?.[1]
        || `cafe147-${category}.${format}`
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
    ['Card Collected', card, 'text-violet-400'],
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
            Category revenue, Cash/UPI/Card collections, operating surplus, and formatted Excel/CSV workbooks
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

      {error && <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</p>}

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
          <div className="flex h-44 items-end gap-2.5 border-b border-slate-800 pb-2">
            {trend.length === 0 ? (
              <p className="mb-4 text-sm text-slate-400">No sales recorded in this period.</p>
            ) : trend.map((item) => (
              <div key={item.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5" title={`${item.date}: ${formatCurrency(item.amount)}`}>
                <div className="w-full max-w-10 rounded-t-lg bg-emerald-500" style={{ height: `${Math.max(6, (item.amount / maxTrend) * 125)}px` }} />
                <span className="text-xs text-slate-400">{item.date.slice(5)}</span>
              </div>
            ))}
          </div>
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
              <span className="text-violet-400">Card {formatCurrency(card)}</span>
            </div>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-800">
              {paymentTotal > 0 && (
                <>
                  <div className="bg-emerald-500" style={{ width: `${(cash / paymentTotal) * 100}%` }} />
                  <div className="bg-blue-500" style={{ width: `${(upi / paymentTotal) * 100}%` }} />
                  <div className="bg-violet-500" style={{ width: `${(card / paymentTotal) * 100}%` }} />
                </>
              )}
            </div>
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
        <h2 className="mb-4 text-base font-semibold text-white">Download Multi-Sheet Excel &amp; CSV Reports</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {REPORTS.map(([key, label]) => (
            <div key={key} className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0b0f15] px-4 py-3">
              <span className="text-sm font-semibold text-white">{label}</span>
              <div className="flex gap-1.5">
                {['xlsx', 'csv'].map((format) => (
                  <button
                    key={format}
                    className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold ${
                      format === 'xlsx'
                        ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                        : 'border border-slate-700 text-slate-300 hover:bg-slate-800'
                    } disabled:opacity-50`}
                    disabled={Boolean(downloading)}
                    onClick={() => download(key, format)}
                    type="button"
                  >
                    <Download size={13} />
                    {downloading === `${key}-${format}` ? '…' : format.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
