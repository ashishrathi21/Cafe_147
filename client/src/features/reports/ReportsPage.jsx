import { useEffect, useMemo, useState } from 'react'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency } from '../../lib/format'

const REPORTS = [
  ['overall', 'Overall Sales'],
  ['gaming', 'Gaming'],
  ['food', 'Food'],
  ['beverage', 'Beverages'],
  ['cigarette', 'Cigarettes'],
  ['other', 'Other'],
  ['expense', 'Expenses'],
  ['payment', 'Payments'],
  ['outstanding', 'Outstanding'],
  ['inventory', 'Inventory'],
  ['closing', 'Day Closings'],
]

const PERIODS = [
  ['today', 'Day'],
  ['yesterday', 'Yesterday'],
  ['week', 'Week'],
  ['month', 'Month'],
  ['year', 'Year'],
  ['custom', 'Custom'],
]

const CHART_CATEGORIES = [
  ['GAMING', 'Gaming', '#20c77a'],
  ['FOOD', 'Food', '#4b8cff'],
  ['BEVERAGE', 'Beverages', '#8b7cf6'],
  ['CIGARETTE', 'Cigarettes', '#f5a524'],
  ['OTHER', 'Other', '#e16b58'],
]

function makeParams(period, from, to) {
  const params = new URLSearchParams({ period })
  if (period === 'custom') {
    params.set('from', from)
    params.set('to', to)
  }
  return params
}

function dateLabel(date, period) {
  if (period === 'year') {
    const [year, month] = date.split('-')
    return new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' })
      .format(new Date(`${year}-${month}-01T00:00:00Z`))
  }
  return date.slice(5)
}

export default function ReportsPage() {
  const [period, setPeriod] = useState('month')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [ledger, setLedger] = useState(null)
  const [loadedQuery, setLoadedQuery] = useState('')
  const [error, setError] = useState('')
  const [downloading, setDownloading] = useState('')
  const query = makeParams(period, from, to).toString()

  useEffect(() => {
    if (period === 'custom' && (!from || !to)) return
    let active = true
    api.get(`/reports/ledger?${query}`)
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
        if (active) setLoadedQuery(query)
      })
    return () => {
      active = false
    }
  }, [period, from, to, query])

  const trend = useMemo(() => Object.entries(ledger?.salesByPeriod || {})
    .sort(([first], [second]) => first.localeCompare(second))
    .slice(-12)
    .map(([date, amount]) => ({ date, amount: Number(amount) })), [ledger])
  const maxTrend = Math.max(...trend.map((item) => item.amount), 1)
  const categories = ledger?.categoryTotals || {}
  const categoryTotal = Object.values(categories).reduce((sum, amount) => sum + Number(amount || 0), 0)
  const paymentTotals = ledger?.paymentTotals || {}
  const cash = Number(paymentTotals.CASH || 0)
  const upi = Number(paymentTotals.UPI || 0)
  const paymentTotal = cash + upi
  const chartSegments = CHART_CATEGORIES.map(([key, label, color], index) => {
    const value = Number(categories[key] || 0)
    const start = CHART_CATEGORIES.slice(0, index).reduce(
      (total, [categoryKey]) => total + (categoryTotal ? Number(categories[categoryKey] || 0) / categoryTotal * 100 : 0),
      0,
    )
    return { key, label, color, value, start, end: start + (categoryTotal ? value / categoryTotal * 100 : 0) }
  })
  const waitingForRange = period === 'custom' && (!from || !to)
  const loading = !waitingForRange && loadedQuery !== query

  async function download(category, format) {
    setError('')
    setDownloading(`${category}-${format}`)
    try {
      const params = makeParams(period, from, to)
      params.set('format', format)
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
    ['Total Sales', ledger?.totalSales, 'text-slate-100'],
    ['Cash', cash, 'text-emerald-400'],
    ['UPI', upi, 'text-blue-400'],
    ['Expenses', ledger?.totalExpenses, 'text-amber-400'],
    ['Net Profit', ledger?.net, 'text-emerald-400'],
    ['Outstanding', ledger?.outstanding, 'text-rose-400'],
  ]

  return (
    <div className="space-y-3">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-950">Owner Reports</h1>
          <p className="text-[10px] text-slate-500">Revenue, cash vs UPI split, and multi-sheet Excel exports</p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {PERIODS.map(([key, label]) => (
            <button
              aria-pressed={period === key}
              className={`rounded-full border px-2.5 py-1 text-[9px] font-semibold ${
                period === key ? 'border-emerald-600 bg-emerald-950 text-emerald-400' : 'border-slate-200 bg-slate-100 text-slate-500'
              }`}
              key={key}
              onClick={() => setPeriod(key)}
              type="button"
            >
              {label}
            </button>
          ))}
          {period === 'custom' && (
            <>
              <input aria-label="Report start date" className="rounded border border-slate-200 bg-slate-950 px-1.5 py-1 text-[9px]" onChange={(event) => setFrom(event.target.value)} type="date" value={from} />
              <input aria-label="Report end date" className="rounded border border-slate-200 bg-slate-950 px-1.5 py-1 text-[9px]" onChange={(event) => setTo(event.target.value)} type="date" value={to} />
            </>
          )}
        </div>
      </header>

      {error && <p role="alert" className="rounded-md border border-rose-700 bg-rose-950/40 px-3 py-2 text-[10px] text-rose-300">{error}</p>}

      <section aria-label="Report totals" className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {metrics.map(([label, amount, color]) => (
          <article className="rounded-lg border border-slate-200 bg-white p-2.5" key={label}>
            <p className="text-[8px] text-slate-500">{label}</p>
            <p className={`mt-0.5 truncate text-sm font-bold ${color}`}>{loading ? '…' : waitingForRange ? '—' : formatCurrency(amount || 0)}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-2 lg:grid-cols-[1.4fr_.6fr]">
        <article className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[10px] font-semibold text-slate-100">Sales Trend</h2>
            {trend.length > 1 && <span className="text-[8px] text-emerald-400">{trend.length} periods</span>}
          </div>
          <div aria-label="Sales by business day or month" className="flex h-[106px] items-end gap-2 border-b border-slate-200 px-2">
            {waitingForRange ? <p className="mb-4 text-[9px] text-slate-500">Choose both dates for a custom range.</p> : loading ? <p className="mb-4 text-[9px] text-slate-500">Loading sales history…</p> : trend.length === 0 ? (
              <p className="mb-4 text-[9px] text-slate-500">No sales recorded in this period.</p>
            ) : trend.map((item) => (
              <div className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" key={item.date} title={`${item.date}: ${formatCurrency(item.amount)}`}>
                <div
                  className="w-full max-w-9 rounded-t bg-emerald-500"
                  style={{ height: `${Math.max(4, item.amount / maxTrend * 70)}px` }}
                />
                <span className="truncate text-[8px] text-slate-500">{dateLabel(item.date, period)}</span>
              </div>
            ))}
          </div>
        </article>

        <article className="rounded-lg border border-slate-200 bg-white p-3">
          <h2 className="text-[10px] font-semibold text-slate-100">Category & Mode Split</h2>
          <div className="mt-2 flex items-center gap-2">
            <div
              aria-label="Sales by category"
              className="relative size-[76px] shrink-0 rounded-full"
              role="img"
              style={{
                background: categoryTotal
                  ? `conic-gradient(${chartSegments.map((segment) => `${segment.color} ${segment.start}% ${segment.end}%`).join(', ')})`
                  : '#29313b',
              }}
            >
              <div className="absolute inset-[15px] grid place-items-center rounded-full bg-slate-100 text-[8px] font-bold text-slate-300">
                {formatCurrency(categoryTotal)}
              </div>
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              {chartSegments.map(({ key, label, color, value }) => (
                <div className="flex items-center justify-between gap-2 text-[8px]" key={key}>
                  <span className="flex items-center gap-1 text-slate-500"><i className="size-1.5 rounded-full" style={{ backgroundColor: color }} />{label}</span>
                  <span className="font-semibold text-slate-300">{formatCurrency(value)}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-2">
            <div className="mb-1 flex justify-between text-[8px]"><span className="text-emerald-400">Cash {formatCurrency(cash)}</span><span className="text-blue-400">UPI {formatCurrency(upi)}</span></div>
            <div className="flex h-1.5 overflow-hidden rounded-full bg-slate-200">
              {paymentTotal > 0 && (
                <>
                  <div className="bg-emerald-500" style={{ width: `${cash / paymentTotal * 100}%` }} />
                  <div className="bg-blue-500" style={{ width: `${upi / paymentTotal * 100}%` }} />
                </>
              )}
            </div>
          </div>
        </article>
      </section>

      <section className="grid gap-2 lg:grid-cols-[1.25fr_.75fr]">
        <div className="grid gap-1.5 sm:grid-cols-2">
          {REPORTS.map(([key, label]) => (
            <article className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-2" key={key}>
              <span className="text-[9px] font-semibold text-slate-200">{label}</span>
              <div className="flex gap-1">
                {['xlsx', 'csv'].map((format) => (
                  <button
                    className={`rounded px-1.5 py-1 text-[8px] font-semibold ${
                      format === 'xlsx' ? 'bg-emerald-950 text-emerald-400' : 'bg-slate-200 text-slate-600'
                    } disabled:opacity-50`}
                    disabled={Boolean(downloading)}
                    key={format}
                    onClick={() => download(key, format)}
                    type="button"
                  >
                    {downloading === `${key}-${format}` ? '…' : format.toUpperCase()}
                  </button>
                ))}
              </div>
            </article>
          ))}
        </div>

        <aside className="rounded-lg border border-slate-200 bg-white p-3">
          <h2 className="text-[10px] font-semibold text-slate-100">Excel Workbook Preview</h2>
          <p className="mt-1 text-[8px] text-slate-500">Includes 3 formatted sheets:</p>
          <div className="mt-1 flex gap-1 text-[8px]">
            <span className="rounded bg-emerald-950 px-1.5 py-0.5 text-emerald-400">Summary</span>
            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-slate-500">Sales Detail</span>
            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-slate-500">Payments</span>
          </div>
          <div className="mt-2 space-y-1 border-t border-slate-200 pt-2 text-[8px]">
            {[
              ['Gaming', categories.GAMING],
              ['Food', categories.FOOD],
              ['Beverages', categories.BEVERAGE],
              ['Cigarettes', categories.CIGARETTE],
              ['Other', categories.OTHER],
            ].map(([label, amount]) => (
              <div className="flex justify-between gap-2" key={label}><span className="text-slate-500">{label}</span><span className="font-semibold text-slate-200">{formatCurrency(amount || 0)}</span></div>
            ))}
            <div className="flex justify-between border-t border-slate-200 pt-1"><span className="text-slate-500">Expenses</span><span className="font-semibold text-amber-400">{formatCurrency(ledger?.totalExpenses || 0)}</span></div>
          </div>
        </aside>
      </section>
    </div>
  )
}
