import { Minus, Plus, QrCode, ShoppingBag } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency, formatDateTime, statusBadgeClass } from '../../lib/format'

const NEXT_STATUS = {
  PENDING: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['COMPLETED'],
}

function fetchOrdersData() {
  return Promise.all([
    api.get('/catalog/products?active=true'),
    api.get('/orders'),
  ])
}

export default function OrdersPage() {
  const [products, setProducts] = useState([])
  const [orders, setOrders] = useState([])
  const [cart, setCart] = useState({})
  const [reference, setReference] = useState('')
  const [customerNote, setCustomerNote] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function loadData() {
    try {
      const [prodRes, ordRes] = await fetchOrdersData()
      setProducts(prodRes.data.products)
      setOrders(ordRes.data.orders)
      setError('')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    fetchOrdersData()
      .then(([prodRes, ordRes]) => {
        if (!active) return
        setProducts(prodRes.data.products)
        setOrders(ordRes.data.orders)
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
    setCart((prev) => {
      const current = prev[product.id] || 0
      const next = Math.max(0, Math.min(product.stockQuantity, current + delta))
      if (next === 0) {
        const copy = { ...prev }
        delete copy[product.id]
        return copy
      }
      return { ...prev, [product.id]: next }
    })
  }

  const cartEntries = Object.entries(cart)
    .map(([id, quantity]) => {
      const product = products.find((p) => p.id === id)
      return product ? { product, quantity } : null
    })
    .filter(Boolean)

  const cartTotal = cartEntries.reduce((sum, entry) => sum + Number(entry.product.price) * entry.quantity, 0)

  async function handleCreateCounterOrder(event) {
    event.preventDefault()
    if (cartEntries.length === 0) return
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      const res = await api.post('/orders', {
        reference: reference || 'Counter Sale',
        customerNote: customerNote || null,
        items: cartEntries.map((e) => ({ productId: e.product.id, quantity: e.quantity })),
      })
      setCart({})
      setReference('')
      setCustomerNote('')
      setNotice(`Created ${res.data.order.orderNumber} and bill ${res.data.bill.billNumber}.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleStatusUpdate(orderId, status) {
    setError('')
    setNotice('')
    try {
      const res = await api.patch(`/orders/${orderId}/status`, { status })
      setNotice(`Order ${res.data.order.orderNumber} marked ${status}.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  const filteredProducts = products.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    p.category?.name.toLowerCase().includes(search.toLowerCase()),
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950">POS & Orders</h1>
          <p className="text-sm text-slate-500">Create counter sales or manage incoming QR customer orders</p>
        </div>
        <Link
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          target="_blank"
          to="/qr-order"
        >
          <QrCode size={16} />
          Open Customer QR Menu
        </Link>
      </div>

      {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">Counter Quick Sale</h2>
            <input
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm sm:w-56"
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search menu…"
              value={search}
            />
          </div>

          {loading ? (
            <p className="text-sm text-slate-500">Loading menu…</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {filteredProducts.map((product) => {
                const qty = cart[product.id] || 0
                return (
                  <div
                    key={product.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="truncate text-sm font-semibold text-slate-900">{product.name}</p>
                      <p className="text-xs text-slate-500">
                        {product.category?.name} · {formatCurrency(product.price)} · {product.stockQuantity} in stock
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        className="grid size-7 place-items-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        disabled={qty === 0}
                        onClick={() => changeQty(product, -1)}
                        type="button"
                      >
                        <Minus size={13} />
                      </button>
                      <span className="w-6 text-center text-sm font-semibold">{qty}</span>
                      <button
                        className="grid size-7 place-items-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40"
                        disabled={qty >= product.stockQuantity}
                        onClick={() => changeQty(product, 1)}
                        type="button"
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-slate-900">
            <ShoppingBag size={18} className="text-amber-600" />
            Current Counter Cart
          </h2>
          <form className="space-y-4" onSubmit={handleCreateCounterOrder}>
            {cartEntries.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">
                Add items from the menu to start a counter sale.
              </p>
            ) : (
              <div className="space-y-2 border-b border-slate-100 pb-4">
                {cartEntries.map(({ product, quantity }) => (
                  <div key={product.id} className="flex justify-between text-sm">
                    <span className="text-slate-700">
                      {product.name} × {quantity}
                    </span>
                    <span className="font-semibold text-slate-900">
                      {formatCurrency(Number(product.price) * quantity)}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between pt-2 text-base font-semibold text-slate-950">
                  <span>Total</span>
                  <span>{formatCurrency(cartTotal)}</span>
                </div>
              </div>
            )}

            <input
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              onChange={(e) => setReference(e.target.value)}
              placeholder="Customer / Table reference (e.g. Table 2)"
              value={reference}
            />
            <input
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              onChange={(e) => setCustomerNote(e.target.value)}
              placeholder="Kitchen note (optional)"
              value={customerNote}
            />
            <button
              className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              disabled={submitting || cartEntries.length === 0}
              type="submit"
            >
              {submitting ? 'Creating Bill…' : 'Create Sale & Generate Bill'}
            </button>
          </form>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-base font-semibold text-slate-900">Orders Queue (QR & Counter)</h2>
        <div className="space-y-3">
          {orders.map((order) => {
            const actions = NEXT_STATUS[order.status] || []
            return (
              <div
                key={order.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 p-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-950">{order.orderNumber}</span>
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(order.status)}`}>
                      {order.status}
                    </span>
                    {order.reference && (
                      <span className="text-xs font-medium text-slate-600">· {order.reference}</span>
                    )}
                    <span className="text-xs text-slate-400">{formatDateTime(order.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-sm text-slate-700">
                    {order.items.map((i) => `${i.productName} ×${i.quantity}`).join(', ')}
                  </p>
                  {order.customerNote && <p className="mt-0.5 text-xs text-amber-800">Note: {order.customerNote}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {order.bill && (
                    <Link
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      to="/bills"
                    >
                      {order.bill.billNumber} ({order.bill.status})
                    </Link>
                  )}
                  {actions.map((nextStatus) => (
                    <button
                      key={nextStatus}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        nextStatus === 'CANCELLED'
                          ? 'border border-rose-200 text-rose-700 hover:bg-rose-50'
                          : 'bg-slate-950 text-white hover:bg-slate-800'
                      }`}
                      onClick={() => handleStatusUpdate(order.id, nextStatus)}
                      type="button"
                    >
                      {nextStatus === 'READY' && !order.bill ? 'Mark Ready & Bill' : `Mark ${nextStatus}`}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
