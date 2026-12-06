import { useEffect, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency, newIdempotencyKey, statusBadgeClass } from '../../lib/format'

const NEXT_STATUS = {
  PENDING: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['COMPLETED'],
}

const CATEGORY_LABELS = {
  FOOD: 'Food',
  BEVERAGE: 'Beverages',
  CIGARETTE: 'Cigarettes',
  OTHER: 'Snacks',
}

function categoryKey(product) {
  return product.category?.type || product.category?.name || 'OTHER'
}

export default function OrdersPage() {
  const [searchParams] = useSearchParams()
  const requestedBillId = searchParams.get('bill')
  const [products, setProducts] = useState([])
  const [orders, setOrders] = useState([])
  const [bills, setBills] = useState([])
  const [cart, setCart] = useState({})
  const [selectedBillId, setSelectedBillId] = useState(requestedBillId || '')
  const [selectedCategory, setSelectedCategory] = useState('ALL')
  const [paymentMode, setPaymentMode] = useState('CASH')
  const [cashPart, setCashPart] = useState('')
  const [upiPart, setUpiPart] = useState('')
  const [reference, setReference] = useState('Counter Sale')
  const [customerNote, setCustomerNote] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function loadData() {
    try {
      const [productResponse, orderResponse, billResponse] = await Promise.all([
        api.get('/catalog/products?active=true'),
        api.get('/orders'),
        api.get('/bills'),
      ])
      setProducts(productResponse.data.products)
      setOrders(orderResponse.data.orders)
      setBills(billResponse.data.bills)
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
      api.get('/catalog/products?active=true'),
      api.get('/orders'),
      api.get('/bills'),
    ])
      .then(([productResponse, orderResponse, billResponse]) => {
        if (!active) return
        setProducts(productResponse.data.products)
        setOrders(orderResponse.data.orders)
        setBills(billResponse.data.bills)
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
  }, [])

  function changeQty(product, delta) {
    setCart((previous) => {
      const current = previous[product.id] || 0
      const next = Math.max(0, Math.min(product.stockQuantity, current + delta))
      if (next === 0) {
        const copy = { ...previous }
        delete copy[product.id]
        return copy
      }
      return { ...previous, [product.id]: next }
    })
  }

  const cartEntries = Object.entries(cart)
    .map(([id, quantity]) => {
      const product = products.find((entry) => entry.id === id)
      return product ? { product, quantity } : null
    })
    .filter(Boolean)
  const totalCents = cartEntries.reduce(
    (sum, entry) => sum + Math.round(Number(entry.product.price) * 100) * entry.quantity,
    0,
  )
  const cartTotal = totalCents / 100
  const selectedBill = bills.find((bill) => bill.id === selectedBillId) || null
  const categories = [...new Set(products.map(categoryKey))]
  const visibleProducts = products.filter((product) => (
    (selectedCategory === 'ALL' || categoryKey(product) === selectedCategory)
    && `${product.name} ${product.category?.name || ''}`.toLowerCase().includes(search.toLowerCase())
  ))
  const pendingOrders = orders.filter((order) => ['PENDING', 'PREPARING'].includes(order.status))
  const activeBills = bills.filter((bill) => bill.status !== 'VOID')

  async function handleSubmit(event) {
    event.preventDefault()
    if (!cartEntries.length) return
    const mixedCashCents = cashPart === '' ? Math.floor(totalCents / 2) : Math.round(Number(cashPart) * 100)
    const mixedUpiCents = upiPart === '' ? totalCents - mixedCashCents : Math.round(Number(upiPart) * 100)
    if (!selectedBillId && paymentMode === 'MIXED') {
      if (mixedCashCents <= 0 || mixedUpiCents <= 0 || mixedCashCents + mixedUpiCents !== totalCents) {
        setError('Cash and UPI amounts must both be positive and add up to the exact bill total.')
        return
      }
    }

    setSubmitting(true)
    setError('')
    setNotice('')
    let createdBill = null
    try {
      if (selectedBillId) {
        const response = await api.post(`/bills/${selectedBillId}/items/bulk`, {
          items: cartEntries.map(({ product, quantity }) => ({ productId: product.id, quantity })),
        })
        setCart({})
        setNotice(`Added items to ${response.data.bill.billNumber}. Assign items to payers in Tabs before collecting payment.`)
      } else {
        const response = await api.post('/orders', {
          reference: reference.trim() || 'Counter Sale',
          customerNote: customerNote.trim() || null,
          items: cartEntries.map(({ product, quantity }) => ({ productId: product.id, quantity })),
        })
        createdBill = response.data.bill
        setCart({})
        setCashPart('')
        setUpiPart('')

        if (Number(createdBill.total) > 0) {
          const billPayerId = createdBill.payers?.[0]?.id
          if (!billPayerId) throw new Error('Sale was created, but its payer could not be loaded. Open Tabs to collect payment.')
          const payments = paymentMode === 'MIXED'
            ? [
                { amount: mixedCashCents / 100, method: 'CASH' },
                { amount: mixedUpiCents / 100, method: 'UPI' },
              ]
            : [{ amount: totalCents / 100, method: paymentMode }]
          for (const payment of payments) {
            await api.post(`/bills/${createdBill.id}/payments`, {
              ...payment,
              billPayerId,
              idempotencyKey: newIdempotencyKey(),
            })
          }
        }
        setNotice(`Created ${response.data.order.orderNumber} and ${createdBill.billNumber}. Payment recorded by ${paymentMode === 'MIXED' ? 'Cash + UPI' : paymentMode}.`)
        setReference('Counter Sale')
        setCustomerNote('')
      }
      await loadData()
    } catch (requestError) {
      const message = getErrorMessage(requestError)
      setError(createdBill
        ? `${createdBill.billNumber} was created, but payment did not finish. Open Tabs and check its balance before trying again. ${message}`
        : message)
      await loadData()
    } finally {
      setSubmitting(false)
    }
  }

  async function handleStatusUpdate(orderId, status) {
    setError('')
    setNotice('')
    try {
      const response = await api.patch(`/orders/${orderId}/status`, { status })
      setNotice(`Order ${response.data.order.orderNumber} marked ${status}.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  const paymentParts = paymentMode === 'MIXED'
    ? {
        cash: cashPart === '' ? Math.floor(totalCents / 2) / 100 : Number(cashPart),
        upi: upiPart === '' ? (totalCents - Math.floor(totalCents / 2)) / 100 : Number(upiPart),
      }
    : null

  return (
    <div className="space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-slate-950">Counter</h1>
          <p className="text-[10px] text-slate-500">Build a walk-in sale or attach items to an open group tab</p>
        </div>
        {pendingOrders.length > 0 && (
          <a className="rounded border border-amber-700 bg-amber-950/30 px-2.5 py-1.5 text-[9px] font-semibold text-amber-300" href="#incoming-orders">
            {pendingOrders.length} incoming QR order{pendingOrders.length === 1 ? '' : 's'}
          </a>
        )}
      </header>

      {error && <p role="alert" className="rounded-md border border-rose-700 bg-rose-950/40 px-3 py-2 text-[10px] text-rose-300">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-emerald-700 bg-emerald-950/40 px-3 py-2 text-[10px] text-emerald-300">{notice}</p>}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_250px]">
        <section>
          <div className="mb-2 flex flex-wrap items-center gap-1">
            <button aria-pressed={selectedCategory === 'ALL'} className={`rounded-full border px-2.5 py-1 text-[9px] font-semibold ${selectedCategory === 'ALL' ? 'border-emerald-600 bg-emerald-950 text-emerald-400' : 'border-slate-200 bg-slate-100 text-slate-500'}`} onClick={() => setSelectedCategory('ALL')} type="button">All</button>
            {categories.map((key) => (
              <button aria-pressed={selectedCategory === key} className={`rounded-full border px-2.5 py-1 text-[9px] font-semibold ${selectedCategory === key ? 'border-emerald-600 bg-emerald-950 text-emerald-400' : 'border-slate-200 bg-slate-100 text-slate-500'}`} key={key} onClick={() => setSelectedCategory(key)} type="button">
                {CATEGORY_LABELS[key] || products.find((product) => categoryKey(product) === key)?.category?.name || key}
              </button>
            ))}
          </div>
          <label className="mb-2 block">
            <span className="sr-only">Search menu</span>
            <input className="w-full max-w-[340px] rounded-md border border-slate-200 bg-slate-950 px-2.5 py-1.5 text-[10px] text-slate-100" onChange={(event) => setSearch(event.target.value)} placeholder="Search items…" value={search} />
          </label>

          {loading ? <p className="p-5 text-center text-xs text-slate-500">Loading menu…</p> : visibleProducts.length === 0 ? (
            <p className="rounded-lg border border-slate-200 bg-white p-5 text-center text-xs text-slate-500">No menu items match this filter.</p>
          ) : (
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {visibleProducts.map((product) => {
                const quantity = cart[product.id] || 0
                const lowStock = product.stockQuantity <= (product.lowStockThreshold || 0)
                return (
                  <article className="flex min-h-[78px] flex-col justify-between rounded-lg border border-slate-200 bg-white p-2" key={product.id}>
                    <div className="min-w-0">
                      <h2 className="truncate text-[10px] font-semibold text-slate-100">{product.name}</h2>
                      <p className="mt-1 text-[8px] text-slate-500">{product.category?.name}</p>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-emerald-400">{formatCurrency(product.price)}</span>
                      <div className="flex items-center gap-1">
                        <span className={`rounded-full px-1.5 py-0.5 text-[7px] font-semibold ${lowStock ? 'bg-amber-950 text-amber-300' : 'bg-emerald-950 text-emerald-300'}`}>
                          {lowStock ? `Low: ${product.stockQuantity}` : `${product.stockQuantity} left`}
                        </span>
                        {quantity === 0 ? (
                          <button aria-label={`Add ${product.name}`} className="grid size-5 place-items-center rounded bg-emerald-600 text-slate-950 disabled:opacity-40" disabled={product.stockQuantity <= 0} onClick={() => changeQty(product, 1)} type="button"><Plus size={12} /></button>
                        ) : (
                          <div className="flex items-center gap-1">
                            <button aria-label={`Remove one ${product.name}`} className="grid size-5 place-items-center rounded bg-slate-200 text-slate-600" onClick={() => changeQty(product, -1)} type="button"><Minus size={11} /></button>
                            <span className="min-w-3 text-center text-[9px] font-semibold">{quantity}</span>
                            <button aria-label={`Add one ${product.name}`} className="grid size-5 place-items-center rounded bg-emerald-600 text-slate-950 disabled:opacity-40" disabled={quantity >= product.stockQuantity} onClick={() => changeQty(product, 1)} type="button"><Plus size={11} /></button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>

        <aside className="flex min-h-[400px] flex-col rounded-lg border border-slate-200 bg-white p-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-100">Counter Cart</h2>
            <span className="text-[8px] text-slate-500">{selectedBill ? 'Group tab' : 'Walk-in / Tab'}</span>
          </div>
          <label className="mt-2 text-[8px] text-slate-500">
            Attach to group tab (optional)
            <select className="mt-1 w-full rounded border border-slate-200 bg-slate-950 px-2 py-1.5 text-[9px] text-slate-100" onChange={(event) => setSelectedBillId(event.target.value)} value={selectedBillId}>
              <option value="">Walk-in (Pay now)</option>
              {activeBills.map((bill) => (
                <option key={bill.id} value={bill.id}>
                  {bill.gamingSession?.resourceLabel || bill.order?.reference || bill.billNumber} · {bill.billNumber} · {formatCurrency(bill.total)}
                </option>
              ))}
            </select>
          </label>
          {selectedBill && <p className="mt-1 text-[8px] text-amber-400">New items stay Unassigned until a payer is chosen in Tabs.</p>}

          <div className="mt-2 flex-1 space-y-1.5 overflow-y-auto">
            {cartEntries.length === 0 ? (
              <p className="rounded bg-slate-950 p-3 text-center text-[9px] text-slate-500">Add items from the menu.</p>
            ) : cartEntries.map(({ product, quantity }) => (
              <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-950 px-2 py-1.5" key={product.id}>
                <span className="min-w-0 truncate text-[9px] text-slate-300">{product.name}</span>
                <div className="flex shrink-0 items-center gap-1">
                  <button aria-label={`Remove one ${product.name}`} className="grid size-5 place-items-center rounded bg-slate-200 text-slate-600" onClick={() => changeQty(product, -1)} type="button"><Minus size={10} /></button>
                  <span className="min-w-3 text-center text-[8px]">{quantity}</span>
                  <button aria-label={`Add one ${product.name}`} className="grid size-5 place-items-center rounded bg-slate-200 text-slate-600 disabled:opacity-40" disabled={quantity >= product.stockQuantity} onClick={() => changeQty(product, 1)} type="button"><Plus size={10} /></button>
                  <span className="ml-1 min-w-8 text-right text-[9px] font-semibold text-slate-200">{formatCurrency(Number(product.price) * quantity)}</span>
                </div>
              </div>
            ))}
          </div>

          {!selectedBillId && (
            <>
              <label className="mt-2 text-[8px] text-slate-500">
                Customer / table
                <input className="mt-1 w-full rounded border border-slate-200 bg-slate-950 px-2 py-1.5 text-[9px] text-slate-100" maxLength="80" onChange={(event) => setReference(event.target.value)} value={reference} />
              </label>
              <div className="mt-2 grid grid-cols-3 gap-1">
                {[
                  ['CASH', 'Pay Cash'],
                  ['UPI', 'Pay UPI'],
                  ['MIXED', 'Mixed'],
                ].map(([value, label]) => (
                  <button aria-pressed={paymentMode === value} className={`rounded px-1.5 py-1.5 text-[8px] font-semibold ${paymentMode === value ? value === 'UPI' ? 'bg-blue-600 text-white' : 'bg-emerald-600 text-slate-950' : 'bg-slate-200 text-slate-500'}`} key={value} onClick={() => setPaymentMode(value)} type="button">{label}</button>
                ))}
              </div>
              {paymentMode === 'MIXED' && (
                <div className="mt-1.5 grid grid-cols-2 gap-1">
                  <label className="text-[8px] text-slate-500">Cash ₹
                    <input className="mt-1 w-full rounded border border-slate-200 bg-slate-950 px-2 py-1 text-[9px] text-slate-100" min="0.01" onChange={(event) => setCashPart(event.target.value)} placeholder={(Math.floor(totalCents / 2) / 100).toFixed(2)} step="0.01" type="number" value={cashPart} />
                  </label>
                  <label className="text-[8px] text-slate-500">UPI ₹
                    <input className="mt-1 w-full rounded border border-slate-200 bg-slate-950 px-2 py-1 text-[9px] text-slate-100" min="0.01" onChange={(event) => setUpiPart(event.target.value)} placeholder={((totalCents - Math.floor(totalCents / 2)) / 100).toFixed(2)} step="0.01" type="number" value={upiPart} />
                  </label>
                  <p className="col-span-2 text-[8px] text-slate-500">Cash {formatCurrency(paymentParts.cash)} + UPI {formatCurrency(paymentParts.upi)} · total {formatCurrency(cartTotal)}</p>
                </div>
              )}
            </>
          )}

          <div className="mt-3 border-t border-slate-200 pt-2">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[9px] text-slate-500">Total</span>
              <strong className="text-lg leading-none text-slate-100">{formatCurrency(cartTotal)}</strong>
            </div>
            <button className={`w-full rounded py-2 text-[9px] font-semibold disabled:opacity-40 ${selectedBillId ? 'bg-emerald-600 text-slate-950' : 'bg-emerald-600 text-slate-950'}`} disabled={submitting || !cartEntries.length} onClick={handleSubmit} type="button">
              {submitting ? 'Processing…' : selectedBill ? "Add to table's tab" : 'Create Sale & Collect'}
            </button>
          </div>
        </aside>
      </div>

      {pendingOrders.length > 0 && (
        <section className="rounded-lg border border-slate-200 bg-white p-2.5" id="incoming-orders">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[10px] font-semibold text-slate-100">Incoming QR Orders</h2>
            <span className="rounded-full bg-amber-950 px-1.5 py-0.5 text-[8px] font-semibold text-amber-300">{pendingOrders.length}</span>
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {pendingOrders.map((order) => (
              <article className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-950 px-2.5 py-2" key={order.id}>
                <div className="min-w-0">
                  <p className="text-[9px] font-semibold text-slate-200">{order.orderNumber} · {order.reference || 'Walk-in'}</p>
                  <p className="truncate text-[8px] text-slate-500">{order.items.map((item) => `${item.productName} ×${item.quantity}`).join(', ')}</p>
                </div>
                <div className="flex gap-1">
                  {(NEXT_STATUS[order.status] || []).map((status) => (
                    <button className={`rounded px-2 py-1 text-[8px] font-semibold ${status === 'CANCELLED' ? 'bg-rose-950 text-rose-300' : 'bg-emerald-950 text-emerald-300'}`} key={status} onClick={() => handleStatusUpdate(order.id, status)} type="button">
                      {status === 'READY' ? 'Mark Ready & Bill' : status === 'PREPARING' ? 'Accept' : status}
                    </button>
                  ))}
                  {order.bill && <span className={`rounded px-1.5 py-1 text-[8px] ${statusBadgeClass(order.bill.status)}`}>{order.bill.billNumber}</span>}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
