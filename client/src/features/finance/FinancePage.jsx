import { Download, Plus, Wallet, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency, formatDateTime, methodBadgeClass } from '../../lib/format'
import { isAdminRole } from '../../lib/permissions'
import { ToastBridge } from '../../lib/toast'
import { useRealtime } from '../../realtime/SocketProvider'

function timestampAtBusinessDayStart(date, cutoffHour) {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day, cutoffHour) - 330 * 60_000).toISOString()
}

const EMPTY_FORM = { categoryId: '', amount: '', description: '', method: 'CASH' }
const EXPENSE_PERIODS = [['today', 'Today'], ['week', '7 Days'], ['month', 'Month'], ['year', 'Year'], ['custom', 'Custom']]
const PAYMENT_METHODS = [['CASH', 'Cash'], ['UPI', 'UPI'], ['CREDIT_CARD', 'Card']]

export default function FinancePage() {
  const { user } = useAuth()
  const { revision } = useRealtime()
  const [date, setDate] = useState('')
  const [cutoffHour, setCutoffHour] = useState(0)
  const [expenses, setExpenses] = useState([])
  const [categories, setCategories] = useState([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [expensePeriod, setExpensePeriod] = useState('today')
  const [expenseFrom, setExpenseFrom] = useState('')
  const [expenseTo, setExpenseTo] = useState('')
  const [expenseCategory, setExpenseCategory] = useState('all')
  const [showForm, setShowForm] = useState(false)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadData = useCallback(async () => {
    const customIncomplete = expensePeriod === 'custom' && (!expenseFrom || !expenseTo)
    const expenseParams = new URLSearchParams({ period: expensePeriod })
    if (expensePeriod === 'custom') {
      expenseParams.set('from', expenseFrom)
      expenseParams.set('to', expenseTo)
    }
    try {
      const [summaryRes, expenseRes, categoryRes] = await Promise.all([
        api.get(`/finance/summary?date=${date}`),
        customIncomplete
          ? Promise.resolve({ data: { expenses: [] } })
          : api.get(`/finance/expenses?${expenseParams}`),
        api.get('/finance/expense-categories'),
      ])
      if (!date) setDate(summaryRes.data.summary.businessDate)
      setCutoffHour(summaryRes.data.summary.businessDayCutoffHour || 0)
      setExpenses(expenseRes.data.expenses || [])
      setCategories(categoryRes.data.categories || [])
      setForm((prev) => ({
        ...prev,
        categoryId: prev.categoryId || categoryRes.data.categories[0]?.id || '',
      }))
      setError('')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [date, expensePeriod, expenseFrom, expenseTo])

  useEffect(() => {
    Promise.resolve().then(loadData)
  }, [loadData, revision])

  async function handleAddExpense(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      await api.post('/finance/expenses', {
        ...form,
        amount: Number(form.amount),
        spentAt: date ? timestampAtBusinessDayStart(date, cutoffHour) : undefined,
      })
      setForm((prev) => ({ ...prev, amount: '', description: '' }))
      setShowForm(false)
      setNotice('Expense recorded.')
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDownloadExpenses() {
    if (expensePeriod === 'custom' && (!expenseFrom || !expenseTo)) {
      setError('Pick both From and To dates before exporting the custom range.')
      return
    }
    setDownloading(true)
    setError('')
    try {
      const params = new URLSearchParams({ period: expensePeriod })
      if (expensePeriod === 'custom') {
        params.set('from', expenseFrom)
        params.set('to', expenseTo)
      }
      if (expenseCategory && expenseCategory !== 'all') {
        params.set('expenseCategory', expenseCategory)
      }
      const response = await api.get(`/reports/expense/export?${params}`, { responseType: 'blob' })
      const url = window.URL.createObjectURL(response.data)
      const link = document.createElement('a')
      link.href = url
      link.download = `cafe147-expenses-${expensePeriod}.xlsx`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setDownloading(false)
    }
  }

  const visibleExpenses = useMemo(() => expenses.filter((e) => (
    expenseCategory === 'all' || e.category.id === expenseCategory
  )), [expenses, expenseCategory])

  const totals = visibleExpenses.reduce((acc, e) => {
    const amt = Number(e.amount)
    acc.total += amt
    if (e.method === 'CASH') acc.cash += amt
    else if (e.method === 'UPI') acc.upi += amt
    else acc.card += amt
    return acc
  }, { total: 0, cash: 0, upi: 0, card: 0 })

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Expenses</h1>
          <p className="mt-1 text-sm text-slate-400">
            Track kitchen supplies, stock purchases, utilities, and daily operating expenses by Cash, UPI, or Card
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdminRole(user?.role) && (
            <button
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#131820] px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              disabled={downloading}
              onClick={handleDownloadExpenses}
              type="button"
            >
              <Download size={16} /> {downloading ? 'Preparing…' : 'Export Excel'}
            </button>
          )}
          <button
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
            onClick={() => setShowForm((v) => !v)}
            type="button"
          >
            {showForm ? <><X size={16} /> Close</> : <><Plus size={16} /> Add Expense</>}
          </button>
        </div>
      </header>

      <ToastBridge error={error} notice={notice} />

      {showForm && (
        <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
          <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-white">
            <Wallet size={18} className="text-emerald-400" />
            Add Expense Entry
          </h2>
          <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={handleAddExpense}>
            <label className="block text-xs text-slate-400">
              Date
              <input
                aria-label="Expense date"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                onChange={(e) => setDate(e.target.value)}
                type="date"
                value={date}
              />
            </label>
            <label className="block text-xs text-slate-400">
              Amount (₹)
              <input
                className="mt-1 w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                min="0.01"
                onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
                placeholder="0.00"
                required
                step="0.01"
                type="number"
                value={form.amount}
              />
            </label>
            <label className="block text-xs text-slate-400">
              Payment Method
              <select
                className="mt-1 w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                onChange={(e) => setForm((p) => ({ ...p, method: e.target.value }))}
                value={form.method}
              >
                {PAYMENT_METHODS.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs text-slate-400">
              Category
              <select
                className="mt-1 w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                onChange={(e) => setForm((p) => ({ ...p, categoryId: e.target.value }))}
                required
                value={form.categoryId}
              >
                {categories.filter((c) => c.isActive).map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs text-slate-400 sm:col-span-2">
              Description (optional)
              <input
                className="mt-1 w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                maxLength="200"
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="e.g. Milk, tea leaves, cue chalk"
                value={form.description}
              />
            </label>
            <div className="flex items-end justify-end gap-2 sm:col-span-2 lg:col-span-3">
              <button
                className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800"
                onClick={() => setShowForm(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                disabled={submitting || categories.length === 0}
                type="submit"
              >
                {submitting ? 'Saving…' : 'Add Expense'}
              </button>
            </div>
          </form>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {EXPENSE_PERIODS.map(([key, label]) => (
            <button
              key={key}
              className={`rounded-full px-4 py-2 text-xs font-semibold ${
                expensePeriod === key ? 'bg-emerald-500 text-slate-950' : 'border border-slate-700 bg-[#131820] text-slate-300'
              }`}
              onClick={() => setExpensePeriod(key)}
              type="button"
            >
              {label}
            </button>
          ))}
          <select
            aria-label="Filter by expense category"
            className="rounded-full border border-slate-700 bg-[#131820] px-3.5 py-2 text-xs text-slate-200"
            onChange={(e) => setExpenseCategory(e.target.value)}
            value={expenseCategory}
          >
            <option value="all">All Categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>

        <div className="flex flex-wrap gap-4 text-sm">
          <span className="text-slate-300">Total: <strong className="text-white">{formatCurrency(totals.total)}</strong></span>
          <span className="text-emerald-400">Cash: <strong>{formatCurrency(totals.cash)}</strong></span>
          <span className="text-blue-400">UPI: <strong>{formatCurrency(totals.upi)}</strong></span>
          <span className="text-fuchsia-400">Card: <strong>{formatCurrency(totals.card)}</strong></span>
        </div>
      </div>

      {expensePeriod === 'custom' && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-800 bg-[#131820] px-4 py-3">
          <span className="text-xs font-semibold text-slate-400">Custom range</span>
          <input
            aria-label="Custom range start date"
            className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2 text-xs text-white"
            onChange={(e) => setExpenseFrom(e.target.value)}
            type="date"
            value={expenseFrom}
          />
          <span className="text-xs text-slate-500">to</span>
          <input
            aria-label="Custom range end date"
            className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2 text-xs text-white"
            onChange={(e) => setExpenseTo(e.target.value)}
            type="date"
            value={expenseTo}
          />
          {(!expenseFrom || !expenseTo) && (
            <span className="text-xs text-amber-400">Pick both dates to load this range</span>
          )}
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-800 bg-[#131820]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-slate-800 bg-[#0b0f15] text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3">Staff</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {loading ? (
                <tr><td className="px-4 py-8 text-center text-slate-400" colSpan="6">Loading expenses…</td></tr>
              ) : visibleExpenses.length === 0 ? (
                <tr><td className="px-4 py-8 text-center text-slate-400" colSpan="6">No expenses recorded in this period.</td></tr>
              ) : visibleExpenses.map((expense) => (
                <tr key={expense.id}>
                  <td className="px-4 py-3 text-slate-400">{formatDateTime(expense.spentAt)}</td>
                  <td className="px-4 py-3 font-medium text-slate-200">{expense.category.name}</td>
                  <td className="px-4 py-3 text-white">{expense.description || '—'}</td>
                  <td className="px-4 py-3 text-slate-400">{expense.createdBy?.name || '—'}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${methodBadgeClass(expense.method)}`}>
                      {expense.method}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-white">{formatCurrency(expense.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
