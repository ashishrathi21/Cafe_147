import { Banknote, Plus, Receipt, RotateCcw, Split, Ban } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency, formatDateTime, newIdempotencyKey, statusBadgeClass } from '../../lib/format'

function fetchBillsData(statusFilter) {
  const query = statusFilter ? `?status=${statusFilter}` : ''
  return Promise.all([
    api.get(`/bills${query}`),
    api.get('/catalog/products?active=true'),
  ])
}

export default function BillsPage() {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()
  const requestedBillId = searchParams.get('bill')
  const [bills, setBills] = useState([])
  const [products, setProducts] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [statusFilter, setStatusFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [payerPaymentForms, setPayerPaymentForms] = useState({})

  const [addProductId, setAddProductId] = useState('')
  const [addQty, setAddQty] = useState(1)

  const [splitNames, setSplitNames] = useState('')
  const [itemSplitSelections, setItemSplitSelections] = useState({})

  async function loadData(keepSelected = true) {
    try {
      const [billsRes, prodRes] = await fetchBillsData(statusFilter)
      setBills(billsRes.data.bills)
      setProducts(prodRes.data.products)
      if (prodRes.data.products.length) {
        setAddProductId((previous) => previous || prodRes.data.products[0].id)
      }
      if (!keepSelected || !billsRes.data.bills.some((b) => b.id === selectedId)) {
        const preferredBill = billsRes.data.bills.find((bill) => bill.id === requestedBillId)
        setSelectedId(preferredBill?.id || billsRes.data.bills[0]?.id || null)
        setPayerPaymentForms({})
      }
      setError('')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    fetchBillsData(statusFilter)
      .then(([billsRes, prodRes]) => {
        if (!active) return
        setBills(billsRes.data.bills)
        setProducts(prodRes.data.products)
        if (prodRes.data.products.length) {
          setAddProductId((previous) => previous || prodRes.data.products[0].id)
        }
        const preferredBill = billsRes.data.bills.find((bill) => bill.id === requestedBillId)
        setSelectedId(preferredBill?.id || billsRes.data.bills[0]?.id || null)
        setPayerPaymentForms({})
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
  }, [statusFilter, requestedBillId])

  const selectedBill = bills.find((b) => b.id === selectedId) || null
  const remaining = selectedBill ? Math.max(0, Number(selectedBill.total) - Number(selectedBill.amountPaid)) : 0
  const billItems = Array.isArray(selectedBill?.items) ? selectedBill.items : []
  const unassignedTotal = selectedBill
    ? billItems
      .filter((item) => !item.billPayerId && (item.payerShares || []).length === 0)
      .reduce((sum, item) => sum + Number(item.lineTotal), 0)
    : 0

  async function handleRecordPayment(event, payer) {
    event.preventDefault()
    if (!selectedBill) return
    setError('')
    setNotice('')
    const form = payerPaymentForms[payer.id] || {}
    const payerPaid = selectedBill.payments
      .filter((payment) => payment.status === 'SUCCEEDED' && payment.billPayerId === payer.id)
      .reduce((sum, payment) => sum + Number(payment.amount), 0)
    const payerRemaining = Math.max(0, Number(payer.allocated) - payerPaid)
    const amount = Number(form.amount || payerRemaining.toFixed(2))
    const method = form.method || 'CASH'
    try {
      const res = await api.post(`/bills/${selectedBill.id}/payments`, {
        amount,
        method,
        billPayerId: payer.id,
        reference: form.reference || null,
        idempotencyKey: newIdempotencyKey(),
      })
      setPayerPaymentForms((previous) => ({ ...previous, [payer.id]: {} }))
      setNotice(`Recorded ${method} payment for ${payer.name} on ${res.data.bill.billNumber}.`)
      await loadData(true)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleAddItem(event) {
    event.preventDefault()
    if (!selectedBill || !addProductId) return
    setError('')
    setNotice('')
    try {
      await api.post(`/bills/${selectedBill.id}/items`, {
        type: 'PRODUCT',
        productId: addProductId,
        quantity: Number(addQty),
      })
      setAddQty(1)
      setNotice('Added item to bill.')
      await loadData(true)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleSplitPayers(event) {
    event.preventDefault()
    if (!selectedBill) return
    const names = splitNames
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (names.length === 0) return

    setError('')
    try {
      await api.put(`/bills/${selectedBill.id}/payers`, { payers: names.map((name) => ({ name })) })
      setSplitNames('')
      setNotice('Added bill payers. Assign items to calculate each payer’s share.')
      await loadData(true)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleAssignItem(itemId, billPayerId) {
    if (!selectedBill) return
    setError('')
    try {
      await api.put(`/bills/${selectedBill.id}/items/${itemId}/payer`, { billPayerId: billPayerId || null })
      setNotice(billPayerId ? 'Item assigned to payer.' : 'Item moved to Unassigned.')
      await loadData(true)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleSplitItem(itemId) {
    if (!selectedBill) return
    const splitPayerIds = itemSplitSelections[itemId] || []
    if (splitPayerIds.length < 2) {
      setError('Choose at least two payers to split this item.')
      return
    }
    setError('')
    try {
      await api.put(`/bills/${selectedBill.id}/items/${itemId}/payer`, { splitPayerIds })
      setNotice('Item split equally between selected payers.')
      setItemSplitSelections((previous) => ({ ...previous, [itemId]: [] }))
      await loadData(true)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleReversePayment(paymentId) {
    const reason = window.prompt('Enter reason for reversing this payment:')
    if (!reason || reason.trim().length < 3) return
    setError('')
    try {
      await api.post(`/bills/payments/${paymentId}/reverse`, { reversalReason: reason.trim() })
      setNotice('Payment reversed.')
      await loadData(true)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleVoidBill() {
    if (!selectedBill) return
    if (!window.confirm(`Void ${selectedBill.billNumber}?`)) return
    setError('')
    try {
      await api.post(`/bills/${selectedBill.id}/void`)
      setNotice(`${selectedBill.billNumber} voided.`)
      await loadData(true)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950">Bills & Payments</h1>
          <p className="text-sm text-slate-500">Add cafe items to gaming bills, assign each item, and collect split payments</p>
        </div>
        <select
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
          onChange={(e) => setStatusFilter(e.target.value)}
          value={statusFilter}
        >
          <option value="">All statuses</option>
          <option value="UNPAID">Unpaid</option>
          <option value="PARTIALLY_PAID">Partially Paid</option>
          <option value="PAID">Paid</option>
          <option value="VOID">Void</option>
        </select>
      </div>

      {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="px-2 text-sm font-semibold text-slate-700">Bills ({bills.length})</h2>
          {loading ? (
            <p className="p-3 text-sm text-slate-500">Loading bills…</p>
          ) : bills.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500">No bills match this filter.</p>
          ) : (
            <div className="max-h-[640px] space-y-2 overflow-y-auto pr-1">
              {bills.map((bill) => (
                <button
                  key={bill.id}
                  className={`w-full rounded-xl border p-3.5 text-left transition ${
                    bill.id === selectedId
                      ? 'border-emerald-500 bg-emerald-50/60'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                  onClick={() => {
                    setSelectedId(bill.id)
                    setPayerPaymentForms({})
                  }}
                  type="button"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-950">{bill.billNumber}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(bill.status)}`}>
                      {bill.status}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                    <span>{bill.source.replace('_', ' ')}</span>
                    <span className="font-semibold text-slate-900">{formatCurrency(bill.total)}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">{formatDateTime(bill.createdAt)}</p>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          {!selectedBill ? (
            <div className="grid h-64 place-items-center text-sm text-slate-500">Select a bill to inspect details.</div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <Receipt size={19} className="text-amber-600" />
                    <h2 className="text-xl font-semibold text-slate-950">{selectedBill.billNumber}</h2>
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(selectedBill.status)}`}>
                      {selectedBill.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Created {formatDateTime(selectedBill.createdAt)} · Source: {selectedBill.source.replace('_', ' ')}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Remaining Balance</p>
                  <p className="text-2xl font-semibold text-slate-950">{formatCurrency(remaining)}</p>
                  <p className="text-xs text-slate-500">
                    Total {formatCurrency(selectedBill.total)} · Paid {formatCurrency(selectedBill.amountPaid)}
                  </p>
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Line Items</h3>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {billItems.map((item) => {
                    const payerShares = item.payerShares || []
                    const splitNamesForItem = payerShares
                      .map((share) => selectedBill.payers.find((payer) => payer.id === share.billPayerId)?.name)
                      .filter(Boolean)
                    const splitValue = payerShares.length ? '__split__' : ''
                    return (
                      <div key={item.id} className="space-y-2 px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <div>
                            <span className="font-medium text-slate-900">{item.description}</span>
                            <span className="ml-2 text-xs text-slate-500">
                              ({Number(item.quantity)} × {formatCurrency(item.unitPrice)})
                            </span>
                          </div>
                          <span className="font-semibold text-slate-900">{formatCurrency(item.lineTotal)}</span>
                        </div>
                        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                          <select
                            aria-label={`Payer for ${item.description}`}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                            disabled={selectedBill.status === 'VOID'}
                            onChange={(event) => {
                              if (event.target.value !== '__split__') handleAssignItem(item.id, event.target.value)
                            }}
                            value={item.billPayerId || (splitNamesForItem.length ? splitValue : '')}
                          >
                            <option value="">Unassigned</option>
                            {payerShares.length > 0 && (
                              <option value="__split__">Split: {splitNamesForItem.join(', ')}</option>
                            )}
                            {selectedBill.payers.map((payer) => (
                              <option key={payer.id} value={payer.id}>{payer.name}</option>
                            ))}
                          </select>
                          <select
                            aria-label={`Choose equal-split payers for ${item.description}`}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                            disabled={selectedBill.status === 'VOID' || selectedBill.payers.length < 2}
                            multiple
                            onChange={(event) => setItemSplitSelections((previous) => ({
                              ...previous,
                              [item.id]: [...event.target.selectedOptions].map((option) => option.value),
                            }))}
                            size={Math.min(3, Math.max(2, selectedBill.payers.length))}
                            value={itemSplitSelections[item.id] || []}
                          >
                            {selectedBill.payers.map((payer) => (
                              <option key={payer.id} value={payer.id}>{payer.name}</option>
                            ))}
                          </select>
                          <button
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50"
                            disabled={selectedBill.status === 'VOID' || selectedBill.payers.length < 2}
                            onClick={() => handleSplitItem(item.id)}
                            type="button"
                          >
                            Split equally
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {selectedBill.status !== 'VOID' && (
                  <form className="mt-3 flex flex-wrap gap-2" onSubmit={handleAddItem}>
                    <select
                      className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                      onChange={(e) => setAddProductId(e.target.value)}
                      value={addProductId}
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatCurrency(p.price)})
                        </option>
                      ))}
                    </select>
                    <input
                      className="w-20 rounded-xl border border-slate-200 px-3 py-2 text-sm"
                      min="1"
                      onChange={(e) => setAddQty(e.target.value)}
                      type="number"
                      value={addQty}
                    />
                    <button
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                      type="submit"
                    >
                      <Plus size={15} /> Add to Bill
                    </button>
                  </form>
                )}
              </div>

              <div className="grid gap-6 border-t border-slate-100 pt-5 md:grid-cols-2">
                <div>
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <Split size={14} /> Bill Payers
                  </h3>
                  <p className="mb-2 text-xs text-slate-500">Payer subtotals are calculated from assigned items.</p>
                  <div className="space-y-1.5">
                    {selectedBill.payers.map((payer) => (
                      <div key={payer.id} className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
                        {(() => {
                          const paid = selectedBill.payments
                            .filter((payment) => payment.status === 'SUCCEEDED' && payment.billPayerId === payer.id)
                            .reduce((sum, payment) => sum + Number(payment.amount), 0)
                          const payerRemaining = Math.max(0, Number(payer.allocated) - paid)
                          const form = payerPaymentForms[payer.id] || {}
                          return (
                            <>
                              <div className="flex justify-between gap-3">
                                <span className="font-medium text-slate-800">{payer.name}</span>
                                <span className="text-right text-slate-600">
                                  Subtotal {formatCurrency(payer.allocated)} · Paid {formatCurrency(paid)} · Remaining {formatCurrency(payerRemaining)}
                                </span>
                              </div>
                              {payerRemaining > 0 && remaining > 0 && selectedBill.status !== 'VOID' && (
                                <form
                                  className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]"
                                  onSubmit={(event) => handleRecordPayment(event, payer)}
                                >
                                  <input
                                    aria-label={`${payer.name} payment amount`}
                                    className="min-w-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                                    max={Math.min(payerRemaining, remaining)}
                                    min="0.01"
                                    onChange={(event) => setPayerPaymentForms((previous) => ({
                                      ...previous,
                                      [payer.id]: { ...previous[payer.id], amount: event.target.value },
                                    }))}
                                    required
                                    step="0.01"
                                    type="number"
                                    value={form.amount === undefined ? payerRemaining.toFixed(2) : form.amount}
                                  />
                                  <select
                                    aria-label={`${payer.name} payment method`}
                                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                                    onChange={(event) => setPayerPaymentForms((previous) => ({
                                      ...previous,
                                      [payer.id]: { ...previous[payer.id], method: event.target.value },
                                    }))}
                                    value={form.method || 'CASH'}
                                  >
                                    <option value="CASH">Cash</option>
                                    <option value="UPI">UPI</option>
                                  </select>
                                  <input
                                    aria-label={`${payer.name} payment reference`}
                                    className="min-w-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                                    onChange={(event) => setPayerPaymentForms((previous) => ({
                                      ...previous,
                                      [payer.id]: { ...previous[payer.id], reference: event.target.value },
                                    }))}
                                    placeholder="UPI ref / note"
                                    value={form.reference || ''}
                                  />
                                  <button
                                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                                    type="submit"
                                  >
                                    Pay
                                  </button>
                                </form>
                              )}
                            </>
                          )
                        })()}
                      </div>
                    ))}
                  </div>
                  {selectedBill.status !== 'VOID' && (
                    <form className="mt-2.5 flex gap-2" onSubmit={handleSplitPayers}>
                      <input
                        className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                        onChange={(e) => setSplitNames(e.target.value)}
                        placeholder="Add payers: Rahul, Amit, Karan"
                        aria-label="Add bill payers"
                        value={splitNames}
                      />
                      <button
                        className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        type="submit"
                      >
                        Add payers
                      </button>
                    </form>
                  )}
                </div>

                <div>
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <Banknote size={14} /> Bill Balance
                  </h3>
                  <div className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm">
                    <div className="flex justify-between"><span>Total bill</span><strong>{formatCurrency(selectedBill.total)}</strong></div>
                    <div className="flex justify-between"><span>Paid so far</span><strong>{formatCurrency(selectedBill.amountPaid)}</strong></div>
                    <div className="flex justify-between border-t border-slate-200 pt-2 text-base">
                      <span>Whole-bill remaining</span><strong>{formatCurrency(remaining)}</strong>
                    </div>
                    {unassignedTotal > 0 && (
                      <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
                        Unassigned items: {formatCurrency(unassignedTotal)}. Assign them before the bill can be fully paid.
                      </p>
                    )}
                    {selectedBill.status === 'VOID' && <p className="text-rose-700">This bill is voided.</p>}
                    {remaining === 0 && selectedBill.status !== 'VOID' && <p className="text-emerald-700">Bill is settled in full.</p>}
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-5">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Payment History</h3>
                  {user?.role === 'ADMIN' && selectedBill.status === 'UNPAID' && (
                    <button
                      className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:underline"
                      onClick={handleVoidBill}
                      type="button"
                    >
                      <Ban size={13} /> Void Bill
                    </button>
                  )}
                </div>
                {selectedBill.payments.length === 0 ? (
                  <p className="text-sm text-slate-500">No payments recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {selectedBill.payments.map((payment) => (
                      <div key={payment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm">
                        <div>
                          <span className="font-semibold text-slate-900">{formatCurrency(payment.amount)}</span>
                          <span className="ml-2 text-xs font-medium text-slate-600">{payment.method}</span>
                          {payment.billPayer && <span className="ml-2 text-xs text-slate-500">by {payment.billPayer.name}</span>}
                          <span className="ml-2 text-xs text-slate-400">{formatDateTime(payment.createdAt)}</span>
                          {payment.reversalReason && (
                            <p className="text-xs text-rose-700">Reversed: {payment.reversalReason}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${statusBadgeClass(payment.status)}`}>
                            {payment.status}
                          </span>
                          {user?.role === 'ADMIN' && payment.status === 'SUCCEEDED' && (
                            <button
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                              onClick={() => handleReversePayment(payment.id)}
                              type="button"
                            >
                              <RotateCcw size={12} /> Reverse
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
