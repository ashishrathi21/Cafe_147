import { useEffect, useState } from 'react'
import { Plus, RotateCcw, XCircle } from 'lucide-react'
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
      const [billsResponse, productsResponse] = await fetchBillsData(statusFilter)
      const nextBills = billsResponse.data.bills
      setBills(nextBills)
      setProducts(productsResponse.data.products)
      if (productsResponse.data.products.length) {
        setAddProductId((previous) => previous || productsResponse.data.products[0].id)
      }
      if (!keepSelected || !nextBills.some((bill) => bill.id === selectedId)) {
        const preferred = nextBills.find((bill) => bill.id === requestedBillId)
        setSelectedId(preferred?.id || nextBills[0]?.id || null)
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
      .then(([billsResponse, productsResponse]) => {
        if (!active) return
        const nextBills = billsResponse.data.bills
        setBills(nextBills)
        setProducts(productsResponse.data.products)
        setAddProductId((previous) => previous || productsResponse.data.products[0]?.id || '')
        const preferred = nextBills.find((bill) => bill.id === requestedBillId)
        setSelectedId(preferred?.id || nextBills[0]?.id || null)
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

  const selectedBill = bills.find((bill) => bill.id === selectedId) || null
  const billItems = Array.isArray(selectedBill?.items) ? selectedBill.items : []
  const payers = Array.isArray(selectedBill?.payers) ? selectedBill.payers : []
  const payments = Array.isArray(selectedBill?.payments) ? selectedBill.payments : []
  const remaining = selectedBill
    ? Math.max(0, Number(selectedBill.total) - Number(selectedBill.amountPaid))
    : 0
  const unassignedTotal = billItems
    .filter((item) => !item.billPayerId && (item.payerShares || []).length === 0)
    .reduce((sum, item) => sum + Number(item.lineTotal), 0)

  async function handleRecordPayment(event, payer) {
    event.preventDefault()
    if (!selectedBill) return
    setError('')
    setNotice('')
    const form = payerPaymentForms[payer.id] || {}
    const payerPaid = payments
      .filter((payment) => payment.status === 'SUCCEEDED' && payment.billPayerId === payer.id)
      .reduce((sum, payment) => sum + Number(payment.amount), 0)
    const payerRemaining = Math.max(0, Number(payer.allocated) - payerPaid)
    try {
      const response = await api.post(`/bills/${selectedBill.id}/payments`, {
        amount: Number(form.amount || payerRemaining.toFixed(2)),
        method: form.method || 'CASH',
        billPayerId: payer.id,
        reference: form.reference || null,
        idempotencyKey: newIdempotencyKey(),
      })
      setPayerPaymentForms((previous) => ({ ...previous, [payer.id]: {} }))
      setNotice(`Recorded ${form.method || 'CASH'} payment for ${payer.name} on ${response.data.bill.billNumber}.`)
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
      setNotice('Added item to bill. Assign it to a payer before closing the tab.')
      await loadData(true)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleSplitPayers(event) {
    event.preventDefault()
    if (!selectedBill) return
    const names = splitNames.split(',').map((name) => name.trim()).filter(Boolean)
    if (!names.length) return
    setError('')
    try {
      await api.put(`/bills/${selectedBill.id}/payers`, { payers: names.map((name) => ({ name })) })
      setSplitNames('')
      setNotice('Added payers. Assign bill items to calculate each payer’s share.')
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
    if (!selectedBill || !window.confirm(`Void ${selectedBill.billNumber}?`)) return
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
    <div className="space-y-3 pb-3">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-slate-950">Tabs</h1>
          <p className="text-[10px] text-slate-500">Split item ownership between players and collect multiple Cash / UPI payments</p>
        </div>
        <div className="flex items-center gap-1.5">
          <select aria-label="Filter tabs by status" className="rounded border border-slate-200 bg-slate-950 px-2 py-1.5 text-[9px] text-slate-100" onChange={(event) => setStatusFilter(event.target.value)} value={statusFilter}>
            <option value="">All tabs</option>
            <option value="UNPAID">Unpaid</option>
            <option value="PARTIALLY_PAID">Partially paid</option>
            <option value="PAID">Paid</option>
            <option value="VOID">Void</option>
          </select>
          <select aria-label="Select tab" className="max-w-56 rounded border border-slate-200 bg-slate-950 px-2 py-1.5 text-[9px] text-slate-100" onChange={(event) => { setSelectedId(event.target.value); setPayerPaymentForms({}) }} value={selectedId || ''}>
            <option value="">Select a tab</option>
            {bills.map((bill) => (
              <option key={bill.id} value={bill.id}>{bill.payers?.[0]?.name || bill.billNumber} · {bill.billNumber} · {bill.status}</option>
            ))}
          </select>
        </div>
      </header>

      {error && <p role="alert" className="rounded-md border border-rose-700 bg-rose-950/40 px-3 py-2 text-[10px] text-rose-300">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-emerald-700 bg-emerald-950/40 px-3 py-2 text-[10px] text-emerald-300">{notice}</p>}

      {loading ? <p className="text-xs text-slate-500">Loading tabs…</p> : !selectedBill ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">No tab selected. Start a game or create a counter sale to open one.</div>
      ) : (
        <>
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="text-sm font-bold text-slate-100">{payers[0]?.name || selectedBill.billNumber}</h2>
                {selectedBill.gamingSession?.gameType && <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[8px] font-semibold text-slate-500">{selectedBill.gamingSession.gameType}</span>}
                <span className="rounded-full border border-slate-200 px-1.5 py-0.5 text-[8px] text-slate-500">{selectedBill.billNumber}</span>
                <span className={`rounded-full border px-1.5 py-0.5 text-[8px] font-semibold ${statusBadgeClass(selectedBill.status)}`}>{selectedBill.status}</span>
              </div>
              <p className="mt-1 text-[9px] text-slate-500">Split by item · Assign each row to a payer card</p>
            </div>
            <div className="flex gap-4 text-right">
              <div><p className="text-[8px] text-slate-500">Total</p><p className="text-sm font-bold text-slate-100">{formatCurrency(selectedBill.total)}</p></div>
              <div><p className="text-[8px] text-slate-500">Paid</p><p className="text-sm font-bold text-emerald-400">{formatCurrency(selectedBill.amountPaid)}</p></div>
              <div><p className="text-[8px] text-slate-500">Balance</p><p className="text-sm font-bold text-rose-400">{formatCurrency(remaining)}</p></div>
            </div>
          </section>

          <div className="grid gap-2.5 lg:grid-cols-[minmax(0,1.1fr)_minmax(260px,.9fr)]">
            <section className="rounded-lg border border-slate-200 bg-white p-2.5">
              <form className="mb-2 flex gap-1.5" onSubmit={handleAddItem}>
                <select aria-label="Add product to tab" className="min-w-0 flex-1 rounded border border-slate-200 bg-slate-950 px-2 py-1.5 text-[9px] text-slate-100" onChange={(event) => setAddProductId(event.target.value)} value={addProductId}>
                  {products.map((product) => <option key={product.id} value={product.id}>{product.name} · {formatCurrency(product.price)}</option>)}
                </select>
                <input aria-label="Quantity" className="w-12 rounded border border-slate-200 bg-slate-950 px-1.5 py-1.5 text-center text-[9px] text-slate-100" min="1" onChange={(event) => setAddQty(event.target.value)} type="number" value={addQty} />
                <button className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1.5 text-[9px] font-semibold text-slate-950 disabled:opacity-50" disabled={selectedBill.status === 'VOID'} type="submit"><Plus size={11} /> Add item</button>
              </form>

              <div className="overflow-hidden rounded-md border border-slate-200">
                <div className="grid grid-cols-[minmax(0,1fr)_34px_72px_minmax(95px,.55fr)] gap-1 bg-slate-100 px-2 py-1.5 text-[8px] text-slate-500">
                  <span>Item</span><span>Qty</span><span>Price</span><span>Paid by</span>
                </div>
                {billItems.length === 0 ? <p className="p-5 text-center text-[9px] text-slate-500">No items on this tab yet.</p> : (
                  <div className="divide-y divide-slate-200">
                    {billItems.map((item) => {
                      const shares = item.payerShares || []
                      const assignedNames = shares
                        .map((share) => payers.find((payer) => payer.id === share.billPayerId)?.name)
                        .filter(Boolean)
                      const isShared = shares.length > 0
                      return (
                        <div className="grid grid-cols-[minmax(0,1fr)_34px_72px_minmax(95px,.55fr)] gap-1 px-2 py-2" key={item.id}>
                          <div className="min-w-0">
                            <p className="truncate text-[9px] font-semibold text-slate-200">{item.description}</p>
                            <p className="mt-0.5 text-[8px] text-slate-500">{formatCurrency(item.lineTotal)} total</p>
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              <select aria-label={`Payer for ${item.description}`} className="max-w-[155px] rounded border border-slate-200 bg-slate-950 px-1.5 py-1 text-[8px] text-slate-200" disabled={selectedBill.status === 'VOID'} onChange={(event) => { if (event.target.value !== '__shared__') handleAssignItem(item.id, event.target.value) }} value={isShared ? '__shared__' : item.billPayerId || ''}>
                                <option value="">Unassigned</option>
                                {isShared && <option value="__shared__">Split: {assignedNames.join(', ')}</option>}
                                {payers.map((payer) => <option key={payer.id} value={payer.id}>{payer.name}</option>)}
                              </select>
                              <select aria-label={`Choose equal-split payers for ${item.description}`} className="max-w-[94px] rounded border border-slate-200 bg-slate-950 px-1 py-1 text-[8px] text-slate-200" disabled={selectedBill.status === 'VOID' || payers.length < 2} multiple onChange={(event) => setItemSplitSelections((previous) => ({ ...previous, [item.id]: [...event.target.selectedOptions].map((option) => option.value) }))} size={Math.min(3, Math.max(2, payers.length))} value={itemSplitSelections[item.id] || []}>
                                {payers.map((payer) => <option key={payer.id} value={payer.id}>{payer.name}</option>)}
                              </select>
                              <button className="rounded border border-slate-200 px-1.5 py-1 text-[8px] font-semibold text-slate-400 disabled:opacity-40" disabled={selectedBill.status === 'VOID' || payers.length < 2} onClick={() => handleSplitItem(item.id)} type="button">Split equally</button>
                            </div>
                          </div>
                          <span className="text-[9px] text-slate-400">{Number(item.quantity)}</span>
                          <span className="text-[9px] font-semibold text-slate-200">{formatCurrency(item.unitPrice)}</span>
                          <span className={`truncate text-[8px] ${isShared || item.billPayerId ? 'text-emerald-400' : 'text-amber-400'}`}>
                            {isShared ? assignedNames.join(', ') : payers.find((payer) => payer.id === item.billPayerId)?.name || 'Unassigned'}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </section>

            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-[10px] font-semibold text-slate-100">Payers</h3>
                <span className="text-[8px] text-slate-500">{payers.length} people</span>
              </div>
              {payers.length === 0 ? <p className="rounded-lg border border-slate-200 bg-white p-4 text-[9px] text-slate-500">Add payers before assigning items.</p> : payers.map((payer, index) => {
                const paid = payments
                  .filter((payment) => payment.status === 'SUCCEEDED' && payment.billPayerId === payer.id)
                  .reduce((sum, payment) => sum + Number(payment.amount), 0)
                const payerRemaining = Math.max(0, Number(payer.allocated) - paid)
                const form = payerPaymentForms[payer.id] || {}
                return (
                  <article className={`rounded-lg border bg-white p-2.5 ${payerRemaining === 0 ? 'border-emerald-800' : index % 2 ? 'border-amber-800' : 'border-blue-800'}`} key={payer.id}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className={`grid size-5 shrink-0 place-items-center rounded-full text-[8px] font-bold ${index % 2 ? 'bg-emerald-950 text-emerald-400' : 'bg-blue-950 text-blue-400'}`}>{payer.name.slice(0, 1).toUpperCase()}</span>
                        <div className="min-w-0">
                          <p className="truncate text-[10px] font-semibold text-slate-100">{payer.name}</p>
                          <p className="text-[8px] text-slate-500">{selectedBill.gamingSession?.gameType || 'Group tab'}</p>
                        </div>
                      </div>
                      <span className={`rounded-full px-1.5 py-0.5 text-[7px] font-semibold ${payerRemaining === 0 ? 'bg-emerald-950 text-emerald-300' : paid > 0 ? 'bg-amber-950 text-amber-300' : 'bg-rose-950 text-rose-300'}`}>
                        {payerRemaining === 0 ? 'Paid' : paid > 0 ? 'Partial' : 'Unpaid'}
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-1 rounded bg-slate-950 p-1.5 text-[8px]">
                      <div><p className="text-slate-500">Owed</p><p className="font-semibold text-slate-200">{formatCurrency(payer.allocated)}</p></div>
                      <div><p className="text-slate-500">Paid</p><p className="font-semibold text-emerald-400">{formatCurrency(paid)}</p></div>
                      <div><p className="text-slate-500">Remaining</p><p className="font-semibold text-rose-400">{formatCurrency(payerRemaining)}</p></div>
                    </div>
                    {payerRemaining > 0 && remaining > 0 && selectedBill.status !== 'VOID' && (
                      <form className="mt-1.5 grid grid-cols-[.8fr_.65fr_1fr_auto] gap-1" onSubmit={(event) => handleRecordPayment(event, payer)}>
                        <input aria-label={`${payer.name} payment amount`} className="min-w-0 rounded border border-slate-200 bg-slate-950 px-1.5 py-1.5 text-[8px] text-slate-100" max={Math.min(payerRemaining, remaining)} min="0.01" onChange={(event) => setPayerPaymentForms((previous) => ({ ...previous, [payer.id]: { ...previous[payer.id], amount: event.target.value } }))} required step="0.01" type="number" value={form.amount === undefined ? payerRemaining.toFixed(2) : form.amount} />
                        <select aria-label={`${payer.name} payment method`} className="rounded border border-slate-200 bg-slate-950 px-1 py-1.5 text-[8px] text-slate-200" onChange={(event) => setPayerPaymentForms((previous) => ({ ...previous, [payer.id]: { ...previous[payer.id], method: event.target.value } }))} value={form.method || 'CASH'}>
                          <option value="CASH">Cash</option><option value="UPI">UPI</option>
                        </select>
                        <input aria-label={`${payer.name} UPI reference`} className="min-w-0 rounded border border-slate-200 bg-slate-950 px-1.5 py-1.5 text-[8px] text-slate-100" onChange={(event) => setPayerPaymentForms((previous) => ({ ...previous, [payer.id]: { ...previous[payer.id], reference: event.target.value } }))} placeholder="UPI ref / note" value={form.reference || ''} />
                        <button className="rounded bg-emerald-600 px-2 py-1.5 text-[8px] font-semibold text-slate-950" type="submit">Pay</button>
                      </form>
                    )}
                  </article>
                )
              })}

              {selectedBill.status !== 'VOID' && (
                <form className="flex gap-1" onSubmit={handleSplitPayers}>
                  <input aria-label="Add bill payers" className="min-w-0 flex-1 rounded border border-slate-200 bg-slate-950 px-2 py-1.5 text-[8px] text-slate-100" onChange={(event) => setSplitNames(event.target.value)} placeholder="Add payers: Rahul, Amit" value={splitNames} />
                  <button className="rounded border border-slate-200 px-2 py-1.5 text-[8px] font-semibold text-slate-400" type="submit"><Plus size={11} /></button>
                </form>
              )}
            </section>
          </div>

          <details className="rounded-lg border border-slate-200 bg-white">
            <summary className="cursor-pointer px-2.5 py-2 text-[9px] font-semibold text-slate-400">Payment History ({payments.length})</summary>
            <div className="space-y-1 px-2.5 pb-2.5">
              {payments.length === 0 ? <p className="text-[8px] text-slate-500">No payments recorded yet.</p> : payments.map((payment) => (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-slate-950 px-2 py-1.5 text-[8px]" key={payment.id}>
                  <span className="text-slate-300">{formatCurrency(payment.amount)} · {payment.method} · {payment.billPayer?.name || 'Unassigned'} · {formatDateTime(payment.createdAt)}</span>
                  <span className="flex items-center gap-1">
                    <span className={`rounded-full px-1.5 py-0.5 ${payment.status === 'SUCCEEDED' ? 'bg-emerald-950 text-emerald-300' : 'bg-rose-950 text-rose-300'}`}>{payment.status}</span>
                    {payment.reversalReason && <span className="text-rose-400">{payment.reversalReason}</span>}
                    {user?.role === 'ADMIN' && payment.status === 'SUCCEEDED' && <button className="inline-flex items-center gap-1 text-rose-400" onClick={() => handleReversePayment(payment.id)} type="button"><RotateCcw size={9} /> Reverse</button>}
                  </span>
                </div>
              ))}
            </div>
          </details>

          <footer className="sticky bottom-1 z-10 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-950/95 px-2.5 py-2 backdrop-blur">
            <div className="flex flex-wrap items-center gap-2 text-[8px]">
              <span className={`rounded-full px-1.5 py-0.5 font-semibold ${unassignedTotal > 0 ? 'bg-amber-950 text-amber-300' : 'bg-emerald-950 text-emerald-300'}`}>Unassigned: {formatCurrency(unassignedTotal)}</span>
              <span className="text-slate-500">{unassignedTotal > 0 ? 'Assign all items before settling the tab' : `Collect remaining ${formatCurrency(remaining)} to close tab`}</span>
            </div>
            {user?.role === 'ADMIN' && selectedBill.status === 'UNPAID' && (
              <button className="inline-flex items-center gap-1 rounded border border-rose-800 px-2 py-1 text-[8px] font-semibold text-rose-300" onClick={handleVoidBill} type="button"><XCircle size={10} /> Void Tab</button>
            )}
          </footer>

        </>
      )}
    </div>
  )
}
