import { useEffect, useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency, formatDateTime } from '../../lib/format'

const CATEGORY_FILTERS = [
  ['ALL', 'All'],
  ['GAMING', 'Games'],
  ['FOOD', 'Food'],
  ['BEVERAGE', 'Beverages'],
  ['CIGARETTE', 'Cigarettes'],
  ['OTHER', 'Other'],
]

const PERIODS = [
  ['today', 'Today'],
  ['yesterday', 'Yesterday'],
  ['week', 'Week'],
  ['month', 'Month'],
  ['year', 'Year'],
  ['custom', 'Custom'],
]

const REPORT_CATEGORY = {
  GAMING: 'gaming',
  FOOD: 'food',
  BEVERAGE: 'beverage',
  CIGARETTE: 'cigarette',
  OTHER: 'other',
}

function filterParams(period, from, to) {
  const params = new URLSearchParams({ period })
  if (period === 'custom') {
    params.set('from', from)
    params.set('to', to)
  }
  return params
}

export default function LedgerPage() {
  const [period, setPeriod] = useState('today')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [category, setCategory] = useState('ALL')
  const [ledger, setLedger] = useState(null)
  const [loadedQuery, setLoadedQuery] = useState('')
  const [downloading, setDownloading] = useState('')
  const [error, setError] = useState('')
  const query = filterParams(period, from, to).toString()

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

  const rows = useMemo(() => (ledger?.rows || []).filter(
    (row) => category === 'ALL' || row.categoryType === category,
  ), [category, ledger])
  const waitingForRange = period === 'custom' && (!from || !to)
  const loading = !waitingForRange && loadedQuery !== query

  async function download(format) {
    setError('')
    setDownloading(format)
    try {
      const reportCategory = REPORT_CATEGORY[category] || 'overall'
      const params = filterParams(period, from, to)
      params.set('format', format)
      const response = await api.get(`/reports/${reportCategory}/export?${params}`, { responseType: 'blob' })
      const filename = response.headers['content-disposition']?.match(/filename="([^"]+)"/)?.[1]
        || `cafe147-${reportCategory}.${format}`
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

  const totals = ledger?.paymentTotals || {}

  return (
    <div className="space-y-3">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-950">Ledger</h1>
          <p className="text-[10px] text-slate-500">Excel-style sheet logs across Games, Food, Beverages, and Cigarettes</p>
        </div>
        <div className="flex gap-1.5">
          <button
            className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1.5 text-[9px] font-semibold text-white disabled:opacity-50"
            disabled={Boolean(downloading)}
            onClick={() => download('xlsx')}
            type="button"
          >
            <Download size={11} /> {downloading === 'xlsx' ? 'Preparing…' : 'Download Excel'}
          </button>
          <button
            className="rounded border border-slate-200 bg-slate-100 px-2 py-1.5 text-[9px] font-semibold text-slate-700 disabled:opacity-50"
            disabled={Boolean(downloading)}
            onClick={() => download('csv')}
            type="button"
          >
            CSV
          </button>
        </div>
      </header>

      {error && <p role="alert" className="rounded-md border border-rose-700 bg-rose-950/40 px-3 py-2 text-[10px] text-rose-300">{error}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Ledger categories" className="flex gap-1">
          {CATEGORY_FILTERS.map(([key, label]) => (
            <button
              aria-pressed={category === key}
              className={`rounded-md border px-2.5 py-1 text-[9px] font-semibold ${
                category === key ? 'border-emerald-600 bg-emerald-950 text-emerald-400' : 'border-slate-200 bg-slate-100 text-slate-500'
              }`}
              key={key}
              onClick={() => setCategory(key)}
              type="button"
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-1">
          {PERIODS.map(([key, label]) => (
            <button
              aria-pressed={period === key}
              className={`rounded-full border px-2 py-1 text-[9px] font-semibold ${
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
              <input aria-label="From date" className="rounded border border-slate-200 bg-slate-950 px-1.5 py-1 text-[9px]" onChange={(event) => setFrom(event.target.value)} type="date" value={from} />
              <input aria-label="To date" className="rounded border border-slate-200 bg-slate-950 px-1.5 py-1 text-[9px]" onChange={(event) => setTo(event.target.value)} type="date" value={to} />
            </>
          )}
        </div>
      </div>

      <section aria-label="Ledger totals" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ['Total', ledger?.totalSales, 'text-slate-100'],
          ['Cash', totals.CASH, 'text-emerald-400'],
          ['UPI', totals.UPI, 'text-blue-400'],
          ['Outstanding', ledger?.outstanding, 'text-rose-400'],
        ].map(([label, amount, color]) => (
          <article className="rounded-lg border border-slate-200 bg-white p-2.5" key={label}>
            <p className="text-[8px] text-slate-500">{label}</p>
            <p className={`mt-0.5 text-sm font-bold ${color}`}>{waitingForRange ? '—' : formatCurrency(amount || 0)}</p>
          </article>
        ))}
      </section>

      {ledger?.exceptions && (ledger.exceptions.voidBills > 0 || ledger.exceptions.reversedPayments > 0) && (
        <p className="rounded-md border border-amber-700 bg-amber-950/30 px-2.5 py-1.5 text-[9px] text-amber-300">
          Excluded from totals: {ledger.exceptions.voidBills} void bill(s), {ledger.exceptions.reversedPayments} reversed payment(s).
        </p>
      )}

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="max-h-[calc(100vh-260px)] overflow-auto">
          <table className="w-full min-w-[720px] text-left text-[9px]">
            <thead className="sticky top-0 z-10 bg-slate-100 text-[8px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-2 py-2">Date</th>
                <th className="px-2 py-2">Time</th>
                <th className="px-2 py-2">Bill No</th>
                <th className="px-2 py-2">Item / Table</th>
                <th className="px-2 py-2">Qty</th>
                <th className="px-2 py-2 text-right">Amount</th>
                <th className="px-2 py-2">Paid by</th>
                <th className="px-2 py-2">Method</th>
                <th className="px-2 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {waitingForRange ? (
                <tr><td className="px-3 py-8 text-center text-slate-500" colSpan="9">Choose both dates for a custom range.</td></tr>
              ) : loading ? (
                <tr><td className="px-3 py-8 text-center text-slate-500" colSpan="9">Loading ledger…</td></tr>
              ) : rows.length === 0 ? (
                <tr><td className="px-3 py-8 text-center text-slate-500" colSpan="9">No sales recorded in this period.</td></tr>
              ) : rows.map((row, index) => (
                <tr className="hover:bg-slate-100" key={`${row.billNumber}-${row.date}-${index}`}>
                  <td className="whitespace-nowrap px-2 py-2 text-slate-500">{formatDateTime(row.date).split(',')[0]}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-slate-500">{formatDateTime(row.date).split(',').slice(1).join(',').trim()}</td>
                  <td className="whitespace-nowrap px-2 py-2 font-semibold text-slate-400">{row.billNumber}</td>
                  <td className="px-2 py-2 font-semibold text-slate-100">{row.description}</td>
                  <td className="px-2 py-2">{row.quantity}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-right font-semibold text-slate-100">{formatCurrency(row.amount)}</td>
                  <td className="px-2 py-2 text-slate-400">{row.payer || 'Unassigned'}</td>
                  <td className="px-2 py-2">
                    <span className={`rounded-full px-1.5 py-0.5 text-[8px] font-semibold ${
                      row.method === 'UPI' ? 'bg-blue-950 text-blue-300' : row.method.includes('CASH') ? 'bg-emerald-950 text-emerald-300' : 'bg-amber-950 text-amber-300'
                    }`}>{row.method}</span>
                  </td>
                  <td className="px-2 py-2">
                    <span className={`rounded-full px-1.5 py-0.5 text-[8px] font-semibold ${
                      row.status === 'PAID' ? 'bg-emerald-950 text-emerald-300' : 'bg-rose-950 text-rose-300'
                    }`}>{row.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
