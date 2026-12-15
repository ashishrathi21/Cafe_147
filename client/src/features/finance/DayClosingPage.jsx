import { AlertTriangle, CalendarCheck, Download, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency, statusBadgeClass } from '../../lib/format'
import { isAdminRole } from '../../lib/permissions'
import { ToastBridge } from '../../lib/toast'
import { useRealtime } from '../../realtime/SocketProvider'

export default function DayClosingPage() {
  const { user } = useAuth()
  const { revision } = useRealtime()
  const [date, setDate] = useState('')
  const [summary, setSummary] = useState(null)
  const [closings, setClosings] = useState([])
  const [openingCash, setOpeningCash] = useState('')
  const [actualCashCounted, setActualCashCounted] = useState('')
  const [discrepancyReason, setDiscrepancyReason] = useState('')
  const [overrideReason, setOverrideReason] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadData = useCallback(async (targetDate = date) => {
    try {
      const [sumRes, closeRes] = await Promise.all([
        api.get(`/finance/summary?date=${targetDate}`),
        api.get('/finance/closings'),
      ])
      const s = sumRes.data.summary
      setSummary(s)
      if (!targetDate) setDate(s.businessDate)
      setOpeningCash(String(s.openingCash ?? 0))
      setClosings(closeRes.data.closings || [])
      setError('')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [date])

  useEffect(() => {
    Promise.resolve().then(() => loadData(''))
  }, [loadData])

  const loadDataRef = useRef(loadData)
  useEffect(() => {
    loadDataRef.current = loadData
  }, [loadData])

  // Refresh the drawer summary as soon as any client records a change, while
  // keeping the business date the admin is currently viewing.
  useEffect(() => {
    if (!revision) return undefined
    Promise.resolve().then(() => loadDataRef.current())
    return undefined
  }, [revision])

  const expectedCash = summary
    ? Number(openingCash || 0) + Number(summary.cashCollected) - Number(summary.cashExpenses) - Number(summary.cashRefunds)
    : 0
  const cashDifference = actualCashCounted === '' ? null : Number(actualCashCounted) - expectedCash
  const hasDiscrepancy = cashDifference !== null && Math.abs(cashDifference) > 0.01

  async function handleCloseDay(event) {
    event.preventDefault()
    if (!summary) return
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      await api.post('/finance/closings', {
        businessDate: summary.businessDate,
        openingCash: Number(openingCash || 0),
        actualCashCounted: Number(actualCashCounted),
        ...(hasDiscrepancy ? { discrepancyReason: discrepancyReason.trim() } : {}),
        ...(overrideReason.trim() ? { overrideReason: overrideReason.trim() } : {}),
      })
      setActualCashCounted('')
      setDiscrepancyReason('')
      setOverrideReason('')
      setNotice('Day closing finalized and snapshot saved.')
      await loadData(summary.businessDate)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleReopen(closingId) {
    const reason = window.prompt('Enter audit reason for reopening this business date:')
    if (!reason || reason.trim().length < 3) return
    setError('')
    setNotice('')
    try {
      await api.post(`/finance/closings/${closingId}/reopen`, { reopenReason: reason.trim() })
      setNotice('Day closing reopened with audit trail. You can now make adjustments and re-close.')
      await loadData(date)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleDownloadDayReport() {
    if (!summary) return
    setDownloading(true)
    setError('')
    try {
      const params = new URLSearchParams({
        period: 'custom',
        from: summary.businessDate,
        to: summary.businessDate,
      })
      const response = await api.get(`/reports/closing/export?${params}`, { responseType: 'blob' })
      const url = window.URL.createObjectURL(response.data)
      const link = document.createElement('a')
      link.href = url
      link.download = `cafe147-day-close-${summary.businessDate}.xlsx`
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

  const endedUnpaid = summary?.endedUnpaidGamingSessions || []
  const outstandingBills = summary?.outstandingBills || []
  const isClosed = summary?.existingClosing && summary.existingClosing.status !== 'REOPENED'

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Day Closing &amp; Cash Reconciliation</h1>
          <p className="mt-1 text-sm text-slate-400">
            Reconcile physical cash drawer, UPI, Credit Card, expenses, and unpaid tabs for {summary?.businessDate || 'today'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label="Business date"
            className="rounded-xl border border-slate-700 bg-[#131820] px-3.5 py-2 text-sm text-white"
            onChange={(e) => {
              setDate(e.target.value)
              loadData(e.target.value)
            }}
            type="date"
            value={date}
          />
          {isAdminRole(user?.role) && summary && (
            <button
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#131820] px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
              disabled={downloading}
              onClick={handleDownloadDayReport}
              type="button"
            >
              <Download size={16} /> {downloading ? 'Preparing…' : 'Day Excel'}
            </button>
          )}
        </div>
      </header>

      <ToastBridge error={error} notice={notice} />

      {loading || !summary ? (
        <p className="text-sm text-slate-400">Calculating daily summary…</p>
      ) : (
        <>
          {(summary.activeGamingSessionsCount > 0 || endedUnpaid.length > 0) && (
            <div className="space-y-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
              {summary.activeGamingSessionsCount > 0 && (
                <p className="flex items-center gap-2 font-semibold">
                  <AlertTriangle size={17} /> {summary.activeGamingSessionsCount} active gaming session(s) are still running on the floor.
                </p>
              )}
              {endedUnpaid.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {endedUnpaid.length} ended gaming session(s) remain unpaid:{' '}
                    {endedUnpaid.map((s) => `${s.resourceLabel} (${formatCurrency(s.remaining)})`).join(', ')}
                  </span>
                  <Link className="rounded-lg border border-amber-400/50 px-3 py-1 text-xs font-semibold hover:bg-amber-500/20" to="/bills">
                    Open Tabs
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* 1. Sales Summary */}
          <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
            <h2 className="mb-4 text-base font-semibold text-white">1. Sales Summary</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {[
                ['Gaming', summary.gamingSales],
                [
                  'Food & Snacks',
                  summary.foodSnackSales ??
                    Number(summary.foodSales || 0) + Number(summary.snackSales || 0),
                ],
                ['Beverages', summary.beverageSales],
                ['Cigarettes', summary.cigaretteSales],
                ['Total Sales', summary.totalSales],
              ].map(([label, val], idx) => (
                <div key={label} className={`rounded-xl border p-4 ${idx === 4 ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-slate-800 bg-[#0b0f15]'}`}>
                  <p className="text-xs text-slate-400">{label}</p>
                  <p className={`mt-1 text-lg font-bold ${idx === 4 ? 'text-emerald-400' : 'text-white'}`}>{formatCurrency(val)}</p>
                </div>
              ))}
            </div>
          </section>

          {/* 2. Collections & Expenses */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
              <h2 className="mb-4 text-base font-semibold text-white">2. Payment Collections &amp; Outstanding</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-[#0b0f15] p-3.5">
                  <p className="text-xs text-slate-400">Cash</p>
                  <p className="mt-1 text-base font-bold text-emerald-400">{formatCurrency(summary.cashCollected)}</p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0b0f15] p-3.5">
                  <p className="text-xs text-slate-400">UPI</p>
                  <p className="mt-1 text-base font-bold text-blue-400">{formatCurrency(summary.upiCollected)}</p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0b0f15] p-3.5">
                  <p className="text-xs text-slate-400">Credit Card</p>
                  <p className="mt-1 text-base font-bold text-fuchsia-400">{formatCurrency(summary.cardCollected)}</p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0b0f15] p-3.5">
                  <p className="text-xs text-slate-400">Outstanding</p>
                  <p className="mt-1 text-base font-bold text-rose-400">{formatCurrency(summary.outstanding)}</p>
                </div>
              </div>
              {outstandingBills.length > 0 && (
                <div className="mt-4 space-y-2">
                  <p className="text-xs font-semibold uppercase text-slate-400">Unpaid Tabs Today</p>
                  {outstandingBills.map((b) => (
                    <Link key={b.id} className="flex justify-between rounded-xl border border-slate-800 bg-[#0b0f15] px-3.5 py-2 text-sm hover:border-amber-500/40" to={`/bills?bill=${b.id}`}>
                      <span className="text-slate-200">{b.tabName || b.billNumber} · {b.payerNames.join(', ') || 'Unassigned'}</span>
                      <span className="font-semibold text-rose-400">{formatCurrency(b.remaining)}</span>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
              <h2 className="mb-4 text-base font-semibold text-white">3. Expenses Breakdown</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-[#0b0f15] p-3.5">
                  <p className="text-xs text-slate-400">Cash Exp.</p>
                  <p className="mt-1 text-base font-bold text-amber-300">{formatCurrency(summary.cashExpenses)}</p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0b0f15] p-3.5">
                  <p className="text-xs text-slate-400">UPI Exp.</p>
                  <p className="mt-1 text-base font-bold text-blue-300">{formatCurrency(summary.upiExpenses)}</p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0b0f15] p-3.5">
                  <p className="text-xs text-slate-400">Card Exp.</p>
                  <p className="mt-1 text-base font-bold text-fuchsia-300">{formatCurrency(summary.cardExpenses)}</p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0b0f15] p-3.5">
                  <p className="text-xs text-slate-400">Total ({summary.expenseCount})</p>
                  <p className="mt-1 text-base font-bold text-white">{formatCurrency(summary.totalExpenses)}</p>
                </div>
              </div>
              <p className="mt-4 text-xs text-slate-400">
                Cash Collected &amp; Cash Expenses above feed the Expected Cash breakdown in section 4.
              </p>
            </section>
          </div>

          {/* 4. Cash Reconciliation */}
          <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
            <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-white">
              <CalendarCheck size={18} className="text-emerald-400" />
              4. Physical Cash Drawer Reconciliation
            </h2>

            <div className="mb-5 grid gap-3 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-[#0b0f15] p-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Expected Cash Breakdown
                </p>
                <dl className="space-y-2 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-400">Opening Cash</dt>
                    <dd className="font-semibold text-white">{formatCurrency(openingCash)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-400">
                      + Cash Collections
                      <span className="mt-0.5 block text-[11px] text-slate-500">
                        Today's bills {formatCurrency(summary.collectedFromTodayBills)} · Old dues {formatCurrency(summary.collectedFromOldDues)}
                      </span>
                    </dt>
                    <dd className="font-semibold text-emerald-400">+{formatCurrency(summary.cashCollected)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-400">− Cash Expenses</dt>
                    <dd className="font-semibold text-amber-300">−{formatCurrency(summary.cashExpenses)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-400">− Cash Refunds</dt>
                    <dd className="font-semibold text-rose-300">−{formatCurrency(summary.cashRefunds)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-slate-800 pt-2">
                    <dt className="font-semibold text-slate-200">= Expected Cash</dt>
                    <dd className="text-base font-bold text-emerald-400">{formatCurrency(expectedCash)}</dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#0b0f15] p-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Counted vs Expected
                </p>
                <dl className="space-y-2 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-400">Counted Cash</dt>
                    <dd className="font-semibold text-white">
                      {actualCashCounted === '' ? '—' : formatCurrency(actualCashCounted)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-400">Expected Cash</dt>
                    <dd className="font-semibold text-emerald-400">{formatCurrency(expectedCash)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-slate-800 pt-2">
                    <dt className="font-semibold text-slate-200">
                      {cashDifference === null
                        ? 'Difference'
                        : cashDifference < -0.01
                          ? 'Cash Short'
                          : cashDifference > 0.01
                            ? 'Cash Excess'
                            : 'Cash Matched'}
                    </dt>
                    <dd className={`text-base font-bold ${hasDiscrepancy ? (cashDifference < 0 ? 'text-rose-400' : 'text-amber-300') : 'text-emerald-400'}`}>
                      {cashDifference === null ? '—' : formatCurrency(Math.abs(cashDifference))}
                    </dd>
                  </div>
                  {hasDiscrepancy && (
                    <p className="text-[11px] text-amber-400">
                      Counted cash is {cashDifference < 0 ? 'less' : 'more'} than expected · a discrepancy reason is required to finalize.
                    </p>
                  )}
                </dl>
                {isAdminRole(user?.role) && !isClosed && (
                  <p className="mt-3 text-[11px] text-slate-500">
                    Enter the counted amount below to update this comparison.
                  </p>
                )}
              </div>
            </div>

            {isClosed ? (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
                <div className="text-sm text-emerald-200">
                  Closed by <strong>{summary.existingClosing.closedBy?.name}</strong>. Expected: {formatCurrency(summary.existingClosing.cashExpected)} · Counted: {formatCurrency(summary.existingClosing.actualCashCounted)} · Difference: {formatCurrency(summary.existingClosing.cashDifference)}.
                  {summary.existingClosing.discrepancyReason && (
                    <p className="mt-1 text-xs text-amber-300">Discrepancy note: {summary.existingClosing.discrepancyReason}</p>
                  )}
                </div>
                {isAdminRole(user?.role) && (
                  <button
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/25"
                    onClick={() => handleReopen(summary.existingClosing.id)}
                    type="button"
                  >
                    <RotateCcw size={14} /> Reopen Day
                  </button>
                )}
              </div>
            ) : !isAdminRole(user?.role) ? (
              <p className="text-sm text-slate-400">Only an administrator can finalize or reopen day closing.</p>
            ) : (
              <form className="grid gap-4 sm:grid-cols-4" onSubmit={handleCloseDay}>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-400">Opening Cash (₹)</span>
                  <input
                    className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                    min="0"
                    onChange={(e) => setOpeningCash(e.target.value)}
                    step="0.01"
                    type="number"
                    value={openingCash}
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-400">Expected Cash</span>
                  <input
                    className="w-full rounded-xl border border-slate-800 bg-[#0b0f15] px-3.5 py-2.5 text-sm font-semibold text-emerald-400"
                    readOnly
                    value={formatCurrency(expectedCash)}
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-400">Actual Counted Cash (₹)</span>
                  <input
                    className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                    min="0"
                    onChange={(e) => setActualCashCounted(e.target.value)}
                    required
                    step="0.01"
                    type="number"
                    value={actualCashCounted}
                  />
                </label>
                <div className="flex flex-col justify-end">
                  <span className={`mb-1.5 text-xs font-semibold ${hasDiscrepancy ? 'text-amber-400' : 'text-emerald-400'}`}>
                    {cashDifference === null
                      ? 'Difference: —'
                      : `${Math.abs(cashDifference) <= 0.01 ? 'Difference' : cashDifference < 0 ? 'Cash Short' : 'Cash Excess'}: ${formatCurrency(Math.abs(cashDifference))}`}
                  </span>
                  <button
                    className="w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                    disabled={submitting}
                    type="submit"
                  >
                    {submitting ? 'Saving…' : 'Finalize Day Close'}
                  </button>
                </div>

                {hasDiscrepancy && (
                  <label className="block sm:col-span-2">
                    <span className="mb-1.5 block text-xs font-semibold text-amber-300">Discrepancy Reason (required)</span>
                    <input
                      className="w-full rounded-xl border border-amber-500/40 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                      minLength="3"
                      onChange={(e) => setDiscrepancyReason(e.target.value)}
                      placeholder="Explain cash shortage or excess…"
                      required
                      value={discrepancyReason}
                    />
                  </label>
                )}

                {endedUnpaid.length > 0 && (
                  <label className="block sm:col-span-2">
                    <span className="mb-1.5 block text-xs font-semibold text-amber-300">Unpaid Gaming Override Reason (required)</span>
                    <input
                      className="w-full rounded-xl border border-amber-500/40 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                      minLength="3"
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="Confirm why unpaid sessions remain open…"
                      required
                      value={overrideReason}
                    />
                  </label>
                )}
              </form>
            )}
          </section>

          {/* Closing History */}
          <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
            <h2 className="mb-4 text-base font-semibold text-white">Day Closing History</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                  <tr>
                    <th className="py-2.5 pr-4">Date</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4 text-right">Sales</th>
                    <th className="py-2.5 pr-4 text-right">Expected Cash</th>
                    <th className="py-2.5 pr-4 text-right">Counted</th>
                    <th className="py-2.5 pr-4 text-right">Diff</th>
                    <th className="py-2.5">Closed By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {closings.map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 pr-4 font-semibold text-white">{String(c.businessDate).slice(0, 10)}</td>
                      <td className="py-3 pr-4">
                        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(c.status || 'CLOSED')}`}>
                          {c.status || 'CLOSED'}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-right text-white">{formatCurrency(c.totalSales)}</td>
                      <td className="py-3 pr-4 text-right text-slate-300">{formatCurrency(c.cashExpected)}</td>
                      <td className="py-3 pr-4 text-right text-slate-300">{formatCurrency(c.actualCashCounted)}</td>
                      <td className="py-3 pr-4 text-right font-semibold text-amber-300">{formatCurrency(c.cashDifference)}</td>
                      <td className="py-3 text-slate-300">{c.closedBy?.name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  )
}
