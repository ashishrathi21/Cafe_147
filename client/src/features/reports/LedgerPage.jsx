import { Download, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency, formatDateTime, methodBadgeClass, statusBadgeClass } from '../../lib/format'
import { ToastBridge } from '../../lib/toast'
import { useRealtime } from '../../realtime/SocketProvider'

const CATEGORY_FILTERS = [
  ['ALL', 'All'],
  ['GAMING', 'Gaming'],
  ['FOOD_SNACK', 'Food & Snacks'],
  ['BEVERAGE', 'Beverages'],
  ['CIGARETTE', 'Cigarettes'],
  ['OTHER', 'Other'],
]

const PERIODS = [
  ['today', 'Today'],
  ['week', '7 Days'],
  ['month', 'Month'],
  ['year', 'Year'],
  ['custom', 'Custom'],
]

const REPORT_CATEGORY = {
  GAMING: 'gaming',
  FOOD_SNACK: 'food-snack',
  BEVERAGE: 'beverage',
  CIGARETTE: 'cigarette',
  OTHER: 'other',
}

export default function LedgerPage() {
  const { revision } = useRealtime()
  const [period, setPeriod] = useState('today')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [category, setCategory] = useState('ALL')
  const [methodFilter, setMethodFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [tableFilter, setTableFilter] = useState('')
  const [search, setSearch] = useState('')
  const [tables, setTables] = useState([])
  const [ledger, setLedger] = useState(null)
  const [loading, setLoading] = useState(true)
  const [downloading, setDownloading] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    api.get('/tables').then(({ data }) => setTables(data.tables)).catch(() => {})
  }, [])

  useEffect(() => {
    if (period === 'custom' && (!from || !to)) return
    let active = true
    const params = new URLSearchParams({ period })
    if (period === 'custom') {
      params.set('from', from)
      params.set('to', to)
    }
    if (methodFilter) params.set('method', methodFilter)
    if (statusFilter) params.set('status', statusFilter)
    if (tableFilter) params.set('tableId', tableFilter)
    if (search.trim()) params.set('search', search.trim())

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
  }, [period, from, to, methodFilter, statusFilter, tableFilter, search, revision])

  const rows = useMemo(() => (ledger?.rows || []).filter(
    (row) => category === 'ALL' || row.categoryType === category,
  ), [category, ledger])

  async function download() {
    setError('')
    setDownloading(true)
    try {
      const reportCategory = REPORT_CATEGORY[category] || 'overall'
      const params = new URLSearchParams({ period })
      if (period === 'custom') {
        params.set('from', from)
        params.set('to', to)
      }
      if (methodFilter) params.set('method', methodFilter)
      if (statusFilter) params.set('status', statusFilter)
      if (tableFilter) params.set('tableId', tableFilter)
      if (search.trim()) params.set('search', search.trim())
      const response = await api.get(`/reports/${reportCategory}/export?${params}`, { responseType: 'blob' })
      const url = window.URL.createObjectURL(response.data)
      const link = document.createElement('a')
      link.href = url
      link.download = `cafe147-ledger-${reportCategory}.xlsx`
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
  // When a single category is selected, show that category's own figures with
  // the same attributes as the overall business (sales, Cash/UPI/Card,
  // outstanding) instead of the whole-business totals.
  const categorySummary = category === 'ALL' ? null : ledger?.categorySummary?.[category]
  const cards = categorySummary
    ? [
        ['Total Sales', categorySummary.sales, 'text-white'],
        ['Cash', categorySummary.cash, 'text-emerald-400'],
        ['UPI', categorySummary.upi, 'text-blue-400'],
        ['Credit Card', categorySummary.card, 'text-fuchsia-400'],
        ['Outstanding', categorySummary.outstanding, 'text-rose-400'],
      ]
    : [
        ['Total Sales', ledger?.totalSales, 'text-white'],
        ['Cash', totals.CASH, 'text-emerald-400'],
        ['UPI', totals.UPI, 'text-blue-400'],
        ['Credit Card', totals.CREDIT_CARD, 'text-fuchsia-400'],
        ['Outstanding', ledger?.outstanding, 'text-rose-400'],
      ]
  const activeCategoryLabel = CATEGORY_FILTERS.find(([key]) => key === category)?.[1]

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Transaction Ledger</h1>
          <p className="mt-1 text-sm text-slate-400">
            Searchable transaction history across Gaming, Food &amp; Snacks, Beverages, and Cigarettes
          </p>
        </div>
        <div className="flex gap-2">
          <button
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            disabled={Boolean(downloading)}
            onClick={download}
            type="button"
          >
            <Download size={16} /> {downloading ? 'Preparing…' : 'Excel'}
          </button>
        </div>
      </header>

      <ToastBridge error={error} />

      <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#131820] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORY_FILTERS.map(([key, label]) => (
              <button
                key={key}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
                  category === key ? 'bg-emerald-500 text-slate-950' : 'border border-slate-700 text-slate-300'
                }`}
                onClick={() => setCategory(key)}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-col items-end gap-2">
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {PERIODS.map(([key, label]) => (
                <button
                  key={key}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                    period === key ? 'bg-emerald-500 text-slate-950' : 'border border-slate-700 text-slate-300'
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
                <input className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-1.5 text-xs text-white" onChange={(e) => setFrom(e.target.value)} type="date" value={from} />
                <input className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-1.5 text-xs text-white" onChange={(e) => setTo(e.target.value)} type="date" value={to} />
              </div>
            )}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute top-3 left-3.5 text-slate-400" size={16} />
            <input
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] py-2.5 pr-3.5 pl-10 text-sm text-white"
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search bill no, tab, item, or payer…"
              value={search}
            />
          </div>
          <select
            className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
            onChange={(e) => setMethodFilter(e.target.value)}
            value={methodFilter}
          >
            <option value="">All Payment Methods</option>
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="CREDIT_CARD">Credit Card</option>
            <option value="UNPAID">Unpaid</option>
          </select>
          <select
            className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
            onChange={(e) => setStatusFilter(e.target.value)}
            value={statusFilter}
          >
            <option value="">All Paid/Unpaid</option>
            <option value="PAID">Paid</option>
            <option value="PARTIALLY_PAID">Partially Paid</option>
            <option value="UNPAID">Unpaid</option>
          </select>
          <select
            className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
            onChange={(e) => setTableFilter(e.target.value)}
            value={tableFilter}
          >
            <option value="">All Tables</option>
            {tables.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {cards.map(([label, val, color]) => (
          <div key={label} className="rounded-2xl border border-slate-800 bg-[#131820] p-4">
            <p className="text-xs text-slate-400">
              {categorySummary ? `${activeCategoryLabel} ${label}` : label}
            </p>
            <p className={`mt-1 text-lg font-bold ${color}`}>{formatCurrency(val || 0)}</p>
          </div>
        ))}
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-800 bg-[#131820]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-slate-800 bg-[#0b0f15] text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Date &amp; Time</th>
                <th className="px-4 py-3">Bill No</th>
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3 text-right">Qty</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Payer</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {loading ? (
                <tr><td className="px-4 py-8 text-center text-slate-400" colSpan="8">Loading ledger…</td></tr>
              ) : rows.length === 0 ? (
                <tr><td className="px-4 py-8 text-center text-slate-400" colSpan="8">No transactions match these filters.</td></tr>
              ) : rows.map((row, idx) => (
                <tr key={`${row.billNumber}-${idx}`}>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-400">{formatDateTime(row.date)}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-300">{row.billNumber}</td>
                  <td className="px-4 py-3 font-medium text-white">{row.description}</td>
                  <td className="px-4 py-3 text-right text-slate-300">{row.quantity}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-white">{formatCurrency(row.amount)}</td>
                  <td className="px-4 py-3 text-slate-300">{row.payer || 'Unassigned'}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${methodBadgeClass(row.method)}`}>
                      {row.method}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(row.status)}`}>
                      {row.status}
                    </span>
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
