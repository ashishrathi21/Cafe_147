import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, SlidersHorizontal } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency, formatDateTime } from '../../lib/format'

function timestampAtBusinessDayStart(date, cutoffHour) {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day, cutoffHour) - 330 * 60_000).toISOString()
}

const EMPTY_FORM = { categoryId: '', amount: '', description: '', method: 'CASH' }
const EXPENSE_PERIODS = [['today', 'Today'], ['week', 'Week'], ['month', 'Month']]

async function downloadReport(category, period, from, to) {
  const params = new URLSearchParams({ format: 'xlsx', period })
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
}

export default function FinancePage() {
  const { user } = useAuth()
  const location = useLocation()
  const [date, setDate] = useState('')
  const [summary, setSummary] = useState(null)
  const [expenses, setExpenses] = useState([])
  const [categories, setCategories] = useState([])
  const [closings, setClosings] = useState([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [actualCashCounted, setActualCashCounted] = useState('')
  const [openingCash, setOpeningCash] = useState('')
  const [closingOverrideReason, setClosingOverrideReason] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const [expensePeriod, setExpensePeriod] = useState('today')
  const [expenseCategory, setExpenseCategory] = useState('all')
  const [manageCategories, setManageCategories] = useState(false)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const applyData = useCallback(([summaryRes, expenseRes, categoryRes, closingRes]) => {
    setSummary(summaryRes.data.summary)
    if (!date) setDate(summaryRes.data.summary.businessDate)
    setExpenses(Array.isArray(expenseRes.data.expenses) ? expenseRes.data.expenses : [])
    setCategories(Array.isArray(categoryRes.data.categories) ? categoryRes.data.categories : [])
    setClosings(Array.isArray(closingRes.data.closings) ? closingRes.data.closings : [])
    setForm((previous) => ({
      ...previous,
      categoryId: previous.categoryId || categoryRes.data.categories[0]?.id || '',
    }))
  }, [date])

  async function loadData() {
    try {
      const responses = await Promise.all([
        api.get(`/finance/summary?date=${date}`),
        api.get(`/finance/expenses?period=${expensePeriod}`),
        api.get('/finance/expense-categories'),
        api.get('/finance/closings'),
      ])
      applyData(responses)
      setError('')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    Promise.all([
      api.get(`/finance/summary?date=${date}`),
      api.get(`/finance/expenses?period=${expensePeriod}`),
      api.get('/finance/expense-categories'),
      api.get('/finance/closings'),
    ])
      .then((responses) => {
        if (!active) return
        applyData(responses)
        setError('')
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
  }, [date, expensePeriod, applyData])

  useEffect(() => {
    if (user?.role !== 'ADMIN') return
    api.get('/settings')
      .then(({ data }) => setOpeningCash((previous) => previous || String(data.settings.defaultOpeningCash ?? 0)))
      .catch((requestError) => setError(getErrorMessage(requestError)))
  }, [user?.role])

  useEffect(() => {
    if (location.hash === '#day-closing') {
      document.getElementById('day-closing')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [location.hash, summary])

  async function handleAddExpense(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      await api.post('/finance/expenses', {
        ...form,
        amount: Number(form.amount),
        spentAt: timestampAtBusinessDayStart(date, summary.businessDayCutoffHour),
      })
      setForm((previous) => ({ ...previous, amount: '', description: '' }))
      setNotice('Expense recorded.')
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleAddCategory(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    try {
      const response = await api.post('/finance/expense-categories', { name: newCategory.trim() })
      setCategories((previous) => [...previous, response.data.category].sort((a, b) => a.name.localeCompare(b.name)))
      setForm((previous) => ({ ...previous, categoryId: response.data.category.id }))
      setNewCategory('')
      setNotice('Expense category added.')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleCloseDay(event) {
    event.preventDefault()
    if (!summary || !hasDayClosingDetails) {
      setError('Day-closing checks are unavailable. Update the server before closing the day.')
      return
    }
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      await api.post('/finance/closings', {
        businessDate: summary.businessDate,
        actualCashCounted: Number(actualCashCounted),
        openingCash: Number(openingCash || 0),
        overrideReason: closingOverrideReason || undefined,
      })
      setActualCashCounted('')
      setClosingOverrideReason('')
      setNotice('Day closing recorded successfully.')
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  const isDayClose = location.hash === '#day-closing'
  const outstandingBills = Array.isArray(summary?.outstandingBills) ? summary.outstandingBills : []
  const endedUnpaidGamingSessions = Array.isArray(summary?.endedUnpaidGamingSessions)
    ? summary.endedUnpaidGamingSessions
    : []
  const hasDayClosingDetails = Array.isArray(summary?.outstandingBills)
    && Array.isArray(summary?.endedUnpaidGamingSessions)
  const visibleExpenses = useMemo(() => expenses.filter((expense) => (
    expenseCategory === 'all' || expense.category.id === expenseCategory
  )), [expenses, expenseCategory])
  const expenseTotals = visibleExpenses.reduce((totals, expense) => {
    const amount = Number(expense.amount)
    totals.total += amount
    if (expense.method === 'CASH') totals.cash += amount
    if (expense.method === 'UPI') totals.upi += amount
    return totals
  }, { total: 0, cash: 0, upi: 0 })
  const expectedCash = summary
    ? Number(openingCash || 0) + Number(summary.cashCollected) - Number(summary.cashExpenses) - Number(summary.cashRefunds)
    : 0
  const cashDifference = actualCashCounted === '' ? null : Number(actualCashCounted) - expectedCash

  return isDayClose ? (
    <div className="space-y-3">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-950">Day Close</h1>
          <p className="text-[10px] text-slate-500">4-step end-of-day reconciliation for {summary?.businessDate || 'business day'}</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            aria-label="Business date"
            className="rounded border border-slate-200 bg-slate-950 px-2 py-1 text-[9px]"
            onChange={(event) => {
              setLoading(true)
              setDate(event.target.value)
            }}
            type="date"
            value={date}
          />
          {user?.role === 'ADMIN' && (
            <button
              className="inline-flex items-center gap-1 rounded bg-slate-100 px-2.5 py-1.5 text-[9px] font-semibold text-slate-500 disabled:opacity-50"
              disabled={downloading}
              onClick={async () => {
                setDownloading(true)
                setError('')
                try {
                  await downloadReport('overall', 'custom', summary.businessDate, summary.businessDate)
                } catch (requestError) {
                  setError(getErrorMessage(requestError))
                } finally {
                  setDownloading(false)
                }
              }}
              type="button"
            >
              <Download size={11} /> {downloading ? 'Preparing…' : 'Download day report'}
            </button>
          )}
        </div>
      </header>

      {error && <p role="alert" className="rounded-md border border-rose-700 bg-rose-950/40 px-3 py-2 text-[10px] text-rose-300">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-emerald-700 bg-emerald-950/40 px-3 py-2 text-[10px] text-emerald-300">{notice}</p>}

      {loading || !summary ? <p className="text-xs text-slate-500">Loading day close…</p> : (
        <>
          {endedUnpaidGamingSessions.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-600 bg-amber-950/35 px-3 py-2 text-[10px] text-amber-300">
              <span>⚠ {endedUnpaidGamingSessions.length} ended game is unpaid: {endedUnpaidGamingSessions.map((session) => `${session.gameType} ${session.resourceLabel} · ${formatCurrency(session.remaining)}`).join(' | ')}</span>
              <Link className="rounded border border-amber-600 px-2 py-1 font-semibold hover:bg-amber-900/50" to="/bills">Resolve Tab</Link>
            </div>
          )}

          <section className="rounded-lg border border-slate-200 bg-white p-3">
            <h2 className="mb-2 text-[10px] font-semibold text-slate-100">1. Sales by Category</h2>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
              {[
                ['Gaming', summary.gamingSales],
                ['Food', summary.foodSales],
                ['Beverages', summary.beverageSales],
                ['Cigarettes', summary.cigaretteSales],
                ['Total Sales', summary.totalSales],
              ].map(([label, amount], index) => (
                <article className={`rounded-md border border-slate-200 bg-slate-950 p-2 ${index === 4 ? 'border-emerald-700' : ''}`} key={label}>
                  <p className="text-[8px] text-slate-500">{label}</p>
                  <p className={`text-xs font-bold ${index === 4 ? 'text-emerald-400' : 'text-slate-200'}`}>{formatCurrency(amount)}</p>
                </article>
              ))}
            </div>
            {Number(summary.otherSales) > 0 && <p className="mt-1 text-[8px] text-slate-500">Other sales: {formatCurrency(summary.otherSales)}</p>}
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-3">
            <h2 className="mb-2 text-[10px] font-semibold text-slate-100">2. Collections & Outstanding</h2>
            <div className="grid gap-1.5 sm:grid-cols-3">
              {[
                ['Cash Collected', summary.cashCollected, 'text-emerald-400'],
                ['UPI Collected', summary.upiCollected, 'text-blue-400'],
                ['Outstanding', summary.outstanding, 'text-rose-400'],
              ].map(([label, amount, color]) => (
                <article className="rounded-md border border-slate-200 bg-slate-950 p-2" key={label}>
                  <p className="text-[8px] text-slate-500">{label}</p>
                  <p className={`text-xs font-bold ${color}`}>{formatCurrency(amount)}</p>
                </article>
              ))}
            </div>
            {Number(summary.cardCollected) > 0 && <p className="mt-1 text-[8px] text-slate-500">Historical card payments: {formatCurrency(summary.cardCollected)}</p>}
            {!hasDayClosingDetails ? (
              <p role="alert" className="mt-2 text-[9px] text-rose-400">Unpaid-bill safety checks are unavailable; closing is disabled.</p>
            ) : outstandingBills.length === 0 ? (
              <p className="mt-2 text-[9px] text-slate-500">No unpaid or partially paid bills created on this business date.</p>
            ) : (
              <div className="mt-2 space-y-1">
                {outstandingBills.map((bill) => (
                  <Link
                    className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-slate-950 px-2 py-1.5 text-[9px] hover:border-amber-600"
                    key={bill.id}
                    to={`/bills?bill=${bill.id}`}
                  >
                    <span className="min-w-0 truncate text-slate-300">{bill.payerNames.join(', ') || 'Unassigned'} · {bill.billNumber}</span>
                    <span className="shrink-0 font-semibold text-amber-400">{formatCurrency(bill.remaining)}</span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-3">
            <h2 className="text-[10px] font-semibold text-slate-100">3. Expenses for the Day</h2>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[8px]">
              <span className="text-slate-500">{summary.expenseCount || 0} entries logged today</span>
              <div className="flex gap-3">
                <span>Cash: <b className="text-emerald-400">{formatCurrency(summary.cashExpenses)}</b></span>
                <span>UPI: <b className="text-blue-400">{formatCurrency(summary.upiExpenses)}</b></span>
                <span>Total: <b className="text-slate-200">{formatCurrency(summary.totalExpenses)}</b></span>
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-3" id="day-closing">
            <h2 className="mb-2 text-[10px] font-semibold text-slate-100">4. Cash Reconciliation</h2>
            {summary.existingClosing ? (
              <p className="rounded border border-emerald-700 bg-emerald-950/40 p-2 text-[10px] text-emerald-300">
                Closed by {summary.existingClosing.closedBy.name}. Counted cash: {formatCurrency(summary.existingClosing.actualCashCounted)}. Difference: {formatCurrency(summary.existingClosing.cashDifference)}.
              </p>
            ) : user?.role !== 'ADMIN' ? (
              <p className="text-[9px] text-slate-500">An administrator can record the final cash count.</p>
            ) : (
              <form className="grid gap-2 sm:grid-cols-4" onSubmit={handleCloseDay}>
                <label className="text-[8px] text-slate-500">Opening Cash
                  <input aria-label="Opening cash" className="mt-1 w-full rounded border border-slate-200 bg-slate-950 px-2 py-1.5 text-[10px] text-slate-100" min="0" onChange={(event) => setOpeningCash(event.target.value)} step="0.01" type="number" value={openingCash || summary.openingCash || 0} />
                </label>
                <label className="text-[8px] text-slate-500">Expected Cash
                  <input className="mt-1 w-full rounded border border-slate-200 bg-slate-950 px-2 py-1.5 text-[10px] text-slate-100" readOnly value={formatCurrency(expectedCash)} />
                </label>
                <label className="text-[8px] text-slate-500">Actual Counted Cash (₹)
                  <input aria-label="Actual cash counted" className="mt-1 w-full rounded border border-slate-200 bg-slate-950 px-2 py-1.5 text-[10px] text-slate-100" min="0" onChange={(event) => setActualCashCounted(event.target.value)} required step="0.01" type="number" value={actualCashCounted} />
                </label>
                <div className="flex flex-col justify-end gap-1">
                  <span className={`text-[8px] ${cashDifference !== null && Math.abs(cashDifference) > 0.01 ? 'text-amber-400' : 'text-emerald-400'}`}>
                    Difference {cashDifference === null ? '—' : formatCurrency(cashDifference)}
                  </span>
                  <button className="rounded bg-emerald-600 px-3 py-1.5 text-[9px] font-semibold text-slate-950 disabled:opacity-50" disabled={submitting || !hasDayClosingDetails || (endedUnpaidGamingSessions.length > 0 && closingOverrideReason.trim().length < 3)} type="submit">
                    {submitting ? 'Closing…' : 'Close Day'}
                  </button>
                </div>
                {endedUnpaidGamingSessions.length > 0 && (
                  <label className="text-[8px] text-amber-400 sm:col-span-4">
                    Admin override reason (required to close)
                    <textarea className="mt-1 w-full rounded border border-amber-700 bg-slate-950 px-2 py-1.5 text-[10px] text-slate-100" maxLength="200" minLength="3" onChange={(event) => setClosingOverrideReason(event.target.value)} required value={closingOverrideReason} />
                  </label>
                )}
              </form>
            )}
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-3">
            <h2 className="mb-2 text-[10px] font-semibold text-slate-100">Recent Day Closings</h2>
            {closings.length === 0 ? <p className="text-[9px] text-slate-500">No days closed yet.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-[9px]">
                  <thead className="border-b border-slate-200 text-[8px] uppercase text-slate-500">
                    <tr><th className="py-1.5 pr-2">Date</th><th className="py-1.5 pr-2">Sales</th><th className="py-1.5 pr-2">Expected</th><th className="py-1.5 pr-2">Counted</th><th className="py-1.5 pr-2">Difference</th><th className="py-1.5">Closed by</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {closings.map((closing) => (
                      <tr key={closing.id}>
                        <td className="py-1.5 pr-2">{String(closing.businessDate).slice(0, 10)}</td>
                        <td className="py-1.5 pr-2">{formatCurrency(closing.totalSales)}</td>
                        <td className="py-1.5 pr-2">{formatCurrency(closing.cashExpected)}</td>
                        <td className="py-1.5 pr-2">{formatCurrency(closing.actualCashCounted)}</td>
                        <td className="py-1.5 pr-2">{formatCurrency(closing.cashDifference)}</td>
                        <td className="py-1.5">{closing.closedBy.name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  ) : (
    <div className="space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-950">Expenses</h1>
          <p className="text-[10px] text-slate-500">Fast row-style expense entry with Cash/UPI tracking</p>
        </div>
        <div className="flex gap-1.5">
          {user?.role === 'ADMIN' && (
            <>
              <button className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-2 py-1.5 text-[9px] font-semibold text-slate-500" onClick={() => setManageCategories((previous) => !previous)} type="button">
                <SlidersHorizontal size={11} /> Manage Categories
              </button>
              <button
                className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1.5 text-[9px] font-semibold text-white disabled:opacity-50"
                disabled={downloading}
                onClick={async () => {
                  setDownloading(true)
                  setError('')
                  try {
                    await downloadReport('expense', expensePeriod)
                  } catch (requestError) {
                    setError(getErrorMessage(requestError))
                  } finally {
                    setDownloading(false)
                  }
                }}
                type="button"
              >
                <Download size={11} /> {downloading ? 'Preparing…' : 'Download Excel'}
              </button>
            </>
          )}
        </div>
      </header>

      {error && <p role="alert" className="rounded-md border border-rose-700 bg-rose-950/40 px-3 py-2 text-[10px] text-rose-300">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-emerald-700 bg-emerald-950/40 px-3 py-2 text-[10px] text-emerald-300">{notice}</p>}

      <form className="grid gap-1.5 rounded-lg border border-slate-200 bg-white p-2 sm:grid-cols-[.8fr_1.1fr_1.6fr_.75fr_1.15fr_auto]" onSubmit={handleAddExpense}>
        <label className="text-[8px] text-slate-500">Date
          <input className="mt-1 w-full rounded border border-slate-200 bg-slate-950 px-1.5 py-1.5 text-[9px] text-slate-100" onChange={(event) => setDate(event.target.value)} type="date" value={date} />
        </label>
        <label className="text-[8px] text-slate-500">Category
          <select className="mt-1 w-full rounded border border-slate-200 bg-slate-950 px-1.5 py-1.5 text-[9px] text-slate-100" onChange={(event) => setForm((previous) => ({ ...previous, categoryId: event.target.value }))} required value={form.categoryId}>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
        <label className="text-[8px] text-slate-500">Description
          <input className="mt-1 w-full rounded border border-slate-200 bg-slate-950 px-1.5 py-1.5 text-[9px] text-slate-100" maxLength="200" onChange={(event) => setForm((previous) => ({ ...previous, description: event.target.value }))} placeholder="e.g. Milk, tea leaves, sugar" required value={form.description} />
        </label>
        <label className="text-[8px] text-slate-500">Amount (₹)
          <input className="mt-1 w-full rounded border border-slate-200 bg-slate-950 px-1.5 py-1.5 text-[9px] text-slate-100" min="0.01" onChange={(event) => setForm((previous) => ({ ...previous, amount: event.target.value }))} required step="0.01" type="number" value={form.amount} />
        </label>
        <fieldset className="min-w-0">
          <legend className="text-[8px] text-slate-500">Mode</legend>
          <div className="mt-1 flex rounded border border-slate-200 bg-slate-950 p-0.5">
            {['CASH', 'UPI'].map((method) => (
              <button className={`flex-1 rounded px-2 py-1 text-[9px] font-semibold ${form.method === method ? 'bg-emerald-950 text-emerald-400' : 'text-slate-500'}`} key={method} onClick={() => setForm((previous) => ({ ...previous, method }))} type="button">
                {method === 'CASH' ? 'Cash' : 'UPI'}
              </button>
            ))}
          </div>
        </fieldset>
        <button className="self-end rounded bg-emerald-600 px-3 py-1.5 text-[9px] font-semibold text-slate-950 disabled:opacity-50" disabled={submitting || categories.length === 0} type="submit">
          {submitting ? 'Adding…' : 'Add'}
        </button>
      </form>

      {manageCategories && user?.role === 'ADMIN' && (
        <form className="flex gap-1.5 rounded-lg border border-slate-200 bg-white p-2" onSubmit={handleAddCategory}>
          <input className="min-w-0 flex-1 rounded border border-slate-200 bg-slate-950 px-2 py-1.5 text-[9px] text-slate-100" maxLength="60" minLength="2" onChange={(event) => setNewCategory(event.target.value)} placeholder="New expense category" required value={newCategory} />
          <button className="rounded bg-emerald-600 px-3 py-1.5 text-[9px] font-semibold text-slate-950" type="submit">Add Category</button>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {EXPENSE_PERIODS.map(([key, label]) => (
            <button aria-pressed={expensePeriod === key} className={`rounded-full border px-2.5 py-1 text-[9px] font-semibold ${expensePeriod === key ? 'border-emerald-600 bg-emerald-950 text-emerald-400' : 'border-slate-200 bg-slate-100 text-slate-500'}`} key={key} onClick={() => { setLoading(true); setExpensePeriod(key) }} type="button">
              {label}
            </button>
          ))}
          <select aria-label="Filter expense category" className="rounded-full border border-slate-200 bg-slate-100 px-2 py-1 text-[9px] text-slate-500" onChange={(event) => setExpenseCategory(event.target.value)} value={expenseCategory}>
            <option value="all">All Categories</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </div>
        <div className="flex gap-3 text-[9px]">
          <span className="text-slate-300">Total: <b>{formatCurrency(expenseTotals.total)}</b></span>
          <span className="text-emerald-400">Cash: <b>{formatCurrency(expenseTotals.cash)}</b></span>
          <span className="text-blue-400">UPI: <b>{formatCurrency(expenseTotals.upi)}</b></span>
        </div>
      </div>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="max-h-[calc(100vh-270px)] overflow-auto">
          <table className="w-full min-w-[520px] text-left text-[9px]">
            <thead className="sticky top-0 bg-slate-100 text-[8px] uppercase text-slate-500">
              <tr><th className="px-2 py-2">Date</th><th className="px-2 py-2">Category</th><th className="px-2 py-2">Description</th><th className="px-2 py-2">Method</th><th className="px-2 py-2 text-right">Amount</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr><td className="px-3 py-8 text-center text-slate-500" colSpan="5">Loading expenses…</td></tr>
              ) : visibleExpenses.length === 0 ? (
                <tr><td className="px-3 py-8 text-center text-slate-500" colSpan="5">No expenses recorded for this period.</td></tr>
              ) : visibleExpenses.map((expense) => (
                <tr className="hover:bg-slate-100" key={expense.id}>
                  <td className="whitespace-nowrap px-2 py-2 text-slate-500">{formatDateTime(expense.spentAt).split(',')[0]}</td>
                  <td className="px-2 py-2 text-slate-300">{expense.category.name}</td>
                  <td className="px-2 py-2 text-slate-200">{expense.description}</td>
                  <td className="px-2 py-2"><span className={`rounded-full px-1.5 py-0.5 text-[8px] font-semibold ${expense.method === 'UPI' ? 'bg-blue-950 text-blue-300' : 'bg-emerald-950 text-emerald-300'}`}>{expense.method === 'UPI' ? 'UPI' : 'Cash'}</span></td>
                  <td className="px-2 py-2 text-right font-semibold text-slate-200">{formatCurrency(expense.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Link className="inline-flex text-[9px] font-semibold text-emerald-400 hover:underline" to="/finance#day-closing">Open Day Close reconciliation →</Link>
    </div>
  )
}
