import { useState } from 'react'
import { api, getErrorMessage } from '../auth/api'

const categories = [
  ['overall', 'Overall business'],
  ['gaming', 'Gaming'],
  ['food', 'Food sales'],
  ['beverage', 'Beverage sales'],
  ['cigarette', 'Cigarette sales'],
  ['other', 'Other sales'],
  ['expense', 'Expenses'],
  ['payment', 'Payment collections'],
  ['outstanding', 'Outstanding bills'],
  ['inventory', 'Inventory'],
  ['closing', 'Day closing'],
]

export default function ReportsPage() {
  const [period, setPeriod] = useState('today')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [format, setFormat] = useState('xlsx')
  const [error, setError] = useState('')
  const [downloading, setDownloading] = useState('')

  async function download(category) {
    setError('')
    setDownloading(category)
    try {
      const params = new URLSearchParams({ format })
      if (period === 'custom') {
        if (!from || !to) throw new Error('Choose both a start and end date.')
        params.set('from', from)
        params.set('to', to)
      } else {
        params.set('period', period)
      }
      const response = await api.get(`/reports/${category}/export?${params}`, { responseType: 'blob' })
      const disposition = response.headers['content-disposition'] || ''
      const filenameMatch = disposition.match(/filename="([^"]+)"/)
      const url = window.URL.createObjectURL(response.data)
      const link = document.createElement('a')
      link.href = url
      link.download = filenameMatch?.[1] || `cafe147-${category}.${format}`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
    } catch (requestError) {
      setError(requestError.message || getErrorMessage(requestError))
    } finally {
      setDownloading('')
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-950">Reports</h1>
        <p className="text-sm text-slate-500">Download accurate sales, collections, inventory, and closing reports</p>
      </div>

      {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}

      <section className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <label className="text-sm font-medium text-slate-700">Period
          <select className="mt-1 block rounded-xl border border-slate-200 px-3 py-2" value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="today">Today / Day</option>
            <option value="yesterday">Yesterday</option>
            <option value="week">This Week</option>
            <option value="month">This Month</option>
            <option value="six-months">Last 6 Months</option>
            <option value="year">This Year</option>
            <option value="custom">Custom range</option>
          </select>
        </label>
        {period === 'custom' && <>
          <label className="text-sm font-medium text-slate-700">From
            <input className="mt-1 block rounded-xl border border-slate-200 px-3 py-2" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="text-sm font-medium text-slate-700">To
            <input className="mt-1 block rounded-xl border border-slate-200 px-3 py-2" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </>}
        <label className="text-sm font-medium text-slate-700">Format
          <select className="mt-1 block rounded-xl border border-slate-200 px-3 py-2" value={format} onChange={(e) => setFormat(e.target.value)}>
            <option value="xlsx">Excel (.xlsx)</option>
            <option value="csv">CSV</option>
          </select>
        </label>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map(([key, label]) => (
          <button key={key} onClick={() => download(key)} disabled={Boolean(downloading)} className="rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm hover:border-emerald-500 disabled:opacity-60">
            <p className="font-semibold text-slate-900">{label}</p>
            <p className="mt-1 text-sm text-slate-500">{downloading === key ? 'Preparing download…' : `Download ${format.toUpperCase()} report`}</p>
          </button>
        ))}
      </section>
    </div>
  )
}
