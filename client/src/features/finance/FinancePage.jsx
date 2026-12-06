import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency, formatDateTime } from '../../lib/format'

function timestampAtBusinessDayStart(date, cutoffHour) {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day, cutoffHour + 1) - 330 * 60_000).toISOString()
}

const EMPTY_FORM = { categoryId: '', amount: '', description: '', method: 'CASH' }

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
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const applyData = useCallback(([summaryRes, expenseRes, categoryRes, closingRes]) => {
    setSummary(summaryRes.data.summary)
    if (!date) setDate(summaryRes.data.summary.businessDate)
    setExpenses(expenseRes.data.expenses)
    setCategories(categoryRes.data.categories)
    setClosings(closingRes.data.closings)
    setForm((previous) => ({
      ...previous,
      categoryId: previous.categoryId || categoryRes.data.categories[0]?.id || '',
    }))
  }, [date])

  async function loadData() {
    try {
      const responses = await Promise.all([
        api.get(`/finance/summary?date=${date}`),
        api.get(`/finance/expenses?date=${date}`),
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
      api.get(`/finance/expenses?date=${date}`),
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
  }, [date, applyData])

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
      setError('Day-closing checks are unavailable. Restart or update the server before closing the day.')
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

  const metricCards = summary ? [
    ['Total sales', summary.totalSales],
    ['Gaming', summary.gamingSales],
    ['Food', summary.foodSales],
    ['Beverages', summary.beverageSales],
    ['Cigarettes', summary.cigaretteSales],
    ['Other', summary.otherSales],
    ['Cash collected', summary.cashCollected],
    ['UPI collected', summary.upiCollected],
    ['Credit card collected', summary.cardCollected],
    ['Outstanding', summary.outstanding],
    ['Expenses', summary.totalExpenses],
    ['Expected cash', summary.cashExpected],
  ] : []
  const outstandingBills = Array.isArray(summary?.outstandingBills) ? summary.outstandingBills : []
  const endedUnpaidGamingSessions = Array.isArray(summary?.endedUnpaidGamingSessions)
    ? summary.endedUnpaidGamingSessions
    : []
  const hasDayClosingDetails = Array.isArray(summary?.outstandingBills)
    && Array.isArray(summary?.endedUnpaidGamingSessions)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950">Expenses & Day Closing</h1>
          <p className="text-sm text-slate-500">Track expenses, collections, and daily cash reconciliation</p>
        </div>
        <label className="text-sm font-medium text-slate-600">
          Business date
          <input
            className="ml-2 rounded-xl border border-slate-200 bg-white px-3 py-2"
            onChange={(event) => {
              setLoading(true)
              setDate(event.target.value)
            }}
            type="date"
            value={date}
          />
        </label>
      </div>

      {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
      {loading ? <p className="text-sm text-slate-500">Loading finance summary…</p> : summary && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {metricCards.map(([label, amount]) => (
              <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
                <p className="mt-2 text-xl font-semibold text-slate-950">{formatCurrency(amount)}</p>
              </div>
            ))}
          </section>

          <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
            <section className="space-y-6">
              <form className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" onSubmit={handleAddExpense}>
                <h2 className="text-base font-semibold text-slate-900">Record an expense</h2>
                {categories.length === 0 ? (
                  <p className="text-sm text-slate-500">Add an expense category before recording expenses.</p>
                ) : (
                  <>
                    <select
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                      onChange={(event) => setForm((previous) => ({ ...previous, categoryId: event.target.value }))}
                      required
                      value={form.categoryId}
                    >
                      {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                    </select>
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                      min="0.01"
                      onChange={(event) => setForm((previous) => ({ ...previous, amount: event.target.value }))}
                      placeholder="Amount (₹)"
                      required
                      step="0.01"
                      type="number"
                      value={form.amount}
                    />
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                      maxLength="200"
                      onChange={(event) => setForm((previous) => ({ ...previous, description: event.target.value }))}
                      placeholder="What was this expense for?"
                      required
                      value={form.description}
                    />
                    <select
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                      onChange={(event) => setForm((previous) => ({ ...previous, method: event.target.value }))}
                      value={form.method}
                    >
                      <option value="CASH">Cash</option>
                      <option value="UPI">UPI</option>
                    </select>
                    <button className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60" disabled={submitting} type="submit">
                      {submitting ? 'Saving…' : 'Save expense'}
                    </button>
                  </>
                )}
              </form>

              {user?.role === 'ADMIN' && (
                <form className="flex gap-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" onSubmit={handleAddCategory}>
                  <input
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    maxLength="60"
                    minLength="2"
                    onChange={(event) => setNewCategory(event.target.value)}
                    placeholder="New expense category"
                    required
                    value={newCategory}
                  />
                  <button className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" type="submit">Add</button>
                </form>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="mb-4 text-base font-semibold text-slate-900">Expenses · {summary.businessDate}</h2>
              {expenses.length === 0 ? (
                <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">No expenses recorded for this date.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {expenses.map((expense) => (
                    <div className="flex flex-wrap items-center justify-between gap-3 py-3" key={expense.id}>
                      <div>
                        <p className="text-sm font-medium text-slate-900">{expense.description}</p>
                        <p className="text-xs text-slate-500">{expense.category.name} · {expense.method} · {formatDateTime(expense.spentAt)}</p>
                      </div>
                      <p className="font-semibold text-slate-900">{formatCurrency(expense.amount)}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-6 border-t border-slate-100 pt-5">
                <h3 className="mb-3 text-sm font-semibold text-slate-900">Outstanding bills · {summary.businessDate}</h3>
                {!hasDayClosingDetails ? (
                  <p role="alert" className="text-sm text-rose-700">
                    Outstanding-bill data is unavailable from the server. Restart or update the server to view day-closing checks.
                  </p>
                ) : outstandingBills.length === 0 ? (
                  <p className="text-sm text-slate-500">No unpaid or partially paid bills created on this business date.</p>
                ) : (
                  <div className="space-y-2">
                    {outstandingBills.map((bill) => (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3" key={bill.id}>
                        <div className="flex flex-wrap justify-between gap-2 text-sm">
                          <span className="font-semibold text-slate-900">{bill.billNumber} · {bill.status}</span>
                          <span className="font-semibold text-slate-900">{formatCurrency(bill.remaining)} due</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          Payers: {bill.payerNames.join(', ') || 'Unassigned'}
                          {bill.responsiblePayerNames.length > 0 && ` · Responsible: ${bill.responsiblePayerNames.join(', ')}`}
                        </p>
                        {bill.gamingSession && <p className="mt-1 text-xs text-slate-500">{bill.gamingSession}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-6 scroll-mt-20 border-t border-slate-100 pt-5" id="day-closing">
                <h3 className="text-sm font-semibold text-slate-900">Close the day</h3>
                {summary.existingClosing ? (
                  <p className="mt-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
                    Closed by {summary.existingClosing.closedBy.name}. Counted cash: {formatCurrency(summary.existingClosing.actualCashCounted)}.
                  </p>
                ) : !hasDayClosingDetails ? (
                  <p role="alert" className="mt-2 text-sm text-rose-700">
                    Day closing is disabled because the server is missing required outstanding-bill checks. Restart or update the server.
                  </p>
                ) : user?.role !== 'ADMIN' ? (
                  <p className="mt-2 text-sm text-slate-500">An administrator can record the final cash count.</p>
                ) : (
                  <form className="mt-3 flex flex-wrap gap-2" onSubmit={handleCloseDay}>
                    {endedUnpaidGamingSessions.length > 0 && (
                      <div className="w-full rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
                        <p className="font-semibold">Ended gaming sessions still have unpaid balances:</p>
                        <ul className="mt-2 list-inside list-disc space-y-1 text-xs">
                          {endedUnpaidGamingSessions.map((session) => (
                            <li key={session.id}>
                              {session.gameType} · {session.resourceLabel} · {session.billNumber} · {formatCurrency(session.remaining)} due ·
                              {' '}responsible: {session.responsiblePayerNames.join(', ') || session.payerNames.join(', ') || 'Unassigned'}
                            </li>
                          ))}
                        </ul>
                        <label className="mt-3 block text-xs font-semibold">
                          Admin override reason (required to close)
                          <textarea
                            className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm font-normal"
                            maxLength="200"
                            minLength="3"
                            onChange={(event) => setClosingOverrideReason(event.target.value)}
                            required
                            value={closingOverrideReason}
                          />
                        </label>
                      </div>
                    )}
                    <input
                      aria-label="Opening cash"
                      className="min-w-32 rounded-xl border border-slate-200 px-3 py-2 text-sm"
                      min="0"
                      onChange={(event) => setOpeningCash(event.target.value)}
                      placeholder="Opening cash (₹)"
                      step="0.01"
                      type="number"
                      value={openingCash}
                    />
                    <input
                      aria-label="Actual cash counted"
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm"
                      min="0"
                      onChange={(event) => setActualCashCounted(event.target.value)}
                      placeholder="Actual cash counted (₹)"
                      required
                      step="0.01"
                      type="number"
                      value={actualCashCounted}
                    />
                    <button
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                      disabled={submitting || (endedUnpaidGamingSessions.length > 0 && closingOverrideReason.trim().length < 3)}
                      type="submit"
                    >
                      Close day
                    </button>
                  </form>
                )}
              </div>
            </section>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="mb-3 text-base font-semibold text-slate-900">Recent day closings</h2>
            {closings.length === 0 ? <p className="text-sm text-slate-500">No days closed yet.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr><th className="py-2 pr-4">Date</th><th className="py-2 pr-4">Sales</th><th className="py-2 pr-4">Expected</th><th className="py-2 pr-4">Counted</th><th className="py-2 pr-4">Difference</th><th className="py-2 pr-4">Closing note</th><th className="py-2">Closed by</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {closings.map((closing) => (
                      <tr key={closing.id}>
                        <td className="py-3 pr-4">{String(closing.businessDate).slice(0, 10)}</td>
                        <td className="py-3 pr-4">{formatCurrency(closing.totalSales)}</td>
                        <td className="py-3 pr-4">{formatCurrency(closing.cashExpected)}</td>
                        <td className="py-3 pr-4">{formatCurrency(closing.actualCashCounted)}</td>
                        <td className={`py-3 pr-4 font-medium ${Number(closing.cashDifference) < 0 ? 'text-rose-700' : 'text-slate-900'}`}>{formatCurrency(closing.cashDifference)}</td>
                        <td className="py-3 pr-4 text-xs text-slate-600">{closing.overrideReason || '—'}</td>
                        <td className="py-3">{closing.closedBy.name}</td>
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
  )
}
