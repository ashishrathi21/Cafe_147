import { Banknote, Plus, Receipt, RotateCcw, Split, Ban } from 'lucide-react'
import { useEffect, useState } from 'react'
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
  const [bills, setBills] = useState([])
  const [products, setProducts] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [statusFilter, setStatusFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [payAmount, setPayAmount] = useState('')
  const [payMethod, setPayMethod] = useState('CASH')
  const [payPayerId, setPayPayerId] = useState()
  const [payReference, setPayReference] = useState('')

  const [addProductId, setAddProductId] = useState('')
  const [addQty, setAddQty] = useState(1)

  const [splitNames, setSplitNames] = useState('')

  async function loadData(keepSelected = true) {
    try {
      const [billsRes, prodRes] = await fetchBillsData(statusFilter)
      setBills(billsRes.data.bills)
      setProducts(prodRes.data.products)
      if (prodRes.data.products.length) {
        setAddProductId((previous) => previous || prodRes.data.products[0].id)
      }
      if (!keepSelected || !billsRes.data.bills.some((b) => b.id === selectedId)) {
        setSelectedId(billsRes.data.bills[0]?.id || null)
        setPayAmount('')
        setPayPayerId(undefined)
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
        setSelectedId(billsRes.data.bills[0]?.id || null)
        setPayAmount('')
        setPayPayerId(undefined)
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
  }, [statusFilter])

  const selectedBill = bills.find((b) => b.id === selectedId) || null
  const remaining = selectedBill ? Math.max(0, Number(selectedBill.total) - Number(selectedBill.amountPaid)) : 0
  const paymentPayerId = payPayerId === undefined
    ? selectedBill?.payers[0]?.id || ''
    : payPayerId

  async function handleRecordPayment(event) {
    event.preventDefault()
    if (!selectedBill) return
    setError('')
    setNotice('')
    try {
      const res = await api.post(`/bills/${selectedBill.id}/payments`, {
        amount: Number(payAmount || remaining.toFixed(2)),
        method: payMethod,
        billPayerId: paymentPayerId || null,
        reference: payReference || null,
        idempotencyKey: newIdempotencyKey(),
      })
      setPayAmount('')
      setPayReference('')
      setNotice(`Recorded ${payMethod} payment on ${res.data.bill.billNumber}.`)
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

    const total = Number(selectedBill.total)
    const share = Math.round((total / names.length) * 100) / 100
    const payers = names.map((name, idx) => ({
      name,
      allocated: idx === names.length - 1 ? Math.round((total - share * (names.length - 1)) * 100) / 100 : share,
    }))

    setError('')
    try {
      await api.put(`/bills/${selectedBill.id}/payers`, { payers })
      setSplitNames('')
      setNotice('Updated bill split.')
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
          <p className="text-sm text-slate-500">Add cafe items to gaming bills, split payers, and collect Cash, UPI, or Credit Card</p>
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
                      ? 'border-amber-400 bg-amber-50/60'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                  onClick={() => {
                    setSelectedId(bill.id)
                    setPayAmount('')
                    setPayPayerId(undefined)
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
                  {selectedBill.items.map((item) => (
                    <div key={item.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                      <div>
                        <span className="font-medium text-slate-900">{item.description}</span>
                        <span className="ml-2 text-xs text-slate-500">
                          ({Number(item.quantity)} × {formatCurrency(item.unitPrice)})
                        </span>
                      </div>
                      <span className="font-semibold text-slate-900">{formatCurrency(item.lineTotal)}</span>
                    </div>
                  ))}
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
                  <div className="space-y-1.5">
                    {selectedBill.payers.map((payer) => (
                      <div key={payer.id} className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
                        <span className="font-medium text-slate-800">{payer.name}</span>
                        <span className="text-slate-600">{formatCurrency(payer.allocated)}</span>
                      </div>
                    ))}
                  </div>
                  {Number(selectedBill.amountPaid) === 0 && selectedBill.status !== 'VOID' && (
                    <form className="mt-2.5 flex gap-2" onSubmit={handleSplitPayers}>
                      <input
                        className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                        onChange={(e) => setSplitNames(e.target.value)}
                        placeholder="Split evenly: Rahul, Aman, Kabir"
                        value={splitNames}
                      />
                      <button
                        className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        type="submit"
                      >
                        Split
                      </button>
                    </form>
                  )}
                </div>

                <div>
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <Banknote size={14} /> Collect Payment
                  </h3>
                  {remaining <= 0 || selectedBill.status === 'VOID' ? (
                    <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">
                      {selectedBill.status === 'VOID' ? 'This bill is voided.' : 'Bill is settled in full.'}
                    </p>
                  ) : (
                    <form className="space-y-2.5" onSubmit={handleRecordPayment}>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                          max={remaining}
                          min="1"
                          onChange={(e) => setPayAmount(e.target.value)}
                          required
                          step="0.01"
                          type="number"
                          value={payAmount || (remaining > 0 ? remaining.toFixed(2) : '')}
                        />
                        <select
                          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                          onChange={(e) => setPayMethod(e.target.value)}
                          value={payMethod}
                        >
                          <option value="CASH">Cash</option>
                          <option value="UPI">UPI</option>
                          <option value="CREDIT_CARD">Credit Card</option>
                        </select>
                      </div>
                      {selectedBill.payers.length > 0 && (
                        <select
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                          onChange={(e) => setPayPayerId(e.target.value)}
                          value={paymentPayerId}
                        >
                          <option value="">Any / Unassigned payer</option>
                          {selectedBill.payers.map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </select>
                      )}
                      <input
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                        onChange={(e) => setPayReference(e.target.value)}
                        placeholder="UPI Ref / Note (optional)"
                        value={payReference}
                      />
                      <button
                        className="w-full rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                        type="submit"
                      >
                        Record {payMethod} Payment
                      </button>
                    </form>
                  )}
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
