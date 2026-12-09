import { Banknote, CreditCard, Plus, Printer, QrCode, Search, ShoppingBag, Smartphone, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency, formatDateTime, newIdempotencyKey, statusBadgeClass } from '../../lib/format'

const NEXT_STATUS = {
  PENDING: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['COMPLETED'],
}

export default function OrdersPage() {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()
  const requestedBillId = searchParams.get('bill') || ''
  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [orders, setOrders] = useState([])
  const [bills, setBills] = useState([])
  const [cart, setCart] = useState({})
  const [selectedBillId, setSelectedBillId] = useState(requestedBillId)
  const [selectedCategoryId, setSelectedCategoryId] = useState('ALL')
  const [paymentMode, setPaymentMode] = useState('UPI')
  const [customerNote, setCustomerNote] = useState('')
  const [search, setSearch] = useState('')
  const [saleOpen, setSaleOpen] = useState(false)
  const [pendingSaleBill, setPendingSaleBill] = useState(null)
  const [pendingPaymentKey, setPendingPaymentKey] = useState('')
  const [attachChoices, setAttachChoices] = useState({})
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function loadData() {
    try {
      const [prodRes, catRes, ordRes, billRes] = await Promise.all([
        api.get('/catalog/products?counter=true'),
        api.get('/catalog/categories'),
        api.get('/orders'),
        api.get('/bills'),
      ])
      setProducts(prodRes.data.products)
      setCategories(catRes.data.categories.filter((c) => c.isActive))
      setOrders(ordRes.data.orders)
      setBills(billRes.data.bills.filter((b) => b.status !== 'VOID'))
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
      api.get('/catalog/products?counter=true'),
      api.get('/catalog/categories'),
      api.get('/orders'),
      api.get('/bills'),
    ])
      .then(([prodRes, catRes, ordRes, billRes]) => {
        if (!active) return
        setProducts(prodRes.data.products)
        setCategories(catRes.data.categories.filter((c) => c.isActive))
        setOrders(ordRes.data.orders)
        setBills(billRes.data.bills.filter((b) => b.status !== 'VOID'))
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
      const max = product.stockTracked ? product.stockQuantity : 99
      const current = prev[product.id] || 0
      const next = Math.max(0, Math.min(max, current + delta))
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
  const visibleProducts = products.filter((p) => (
    (selectedCategoryId === 'ALL' || p.categoryId === selectedCategoryId)
    && `${p.name} ${p.category?.name || ''}`.toLowerCase().includes(search.toLowerCase())
  ))
  const openTabs = bills.filter((b) => !b.closedAt)

  async function handleCounterCheckout(event) {
    event.preventDefault()
    if (!cartEntries.length) return
    setSubmitting(true)
    setError('')
    setNotice('')
    let bill = pendingSaleBill
    let paymentKey = pendingPaymentKey
    try {
      if (selectedBillId) {
        const { data } = await api.post(`/bills/${selectedBillId}/items/bulk`, {
          items: cartEntries.map((e) => ({ productId: e.product.id, quantity: e.quantity })),
        })
        setCart({})
        setSaleOpen(false)
        setNotice(`Added items to tab ${data.bill.billNumber}.`)
      } else {
        if (!bill) {
          const { data } = await api.post('/orders', {
            reference: 'Direct Counter Sale',
            customerNote: customerNote.trim() || null,
            items: cartEntries.map((e) => ({ productId: e.product.id, quantity: e.quantity })),
          })
          bill = data.bill
          setPendingSaleBill(bill)
          paymentKey = newIdempotencyKey()
          setPendingPaymentKey(paymentKey)
        }
        const amountDue = Math.max(0, Number(bill.total) - Number(bill.amountPaid))
        if (amountDue > 0) {
          await api.post(`/bills/${bill.id}/payments`, {
            amount: amountDue,
            method: paymentMode,
            billPayerId: bill.payers[0]?.id || null,
            idempotencyKey: paymentKey || newIdempotencyKey(),
          })
        }
        setCart({})
        setSaleOpen(false)
        setPendingSaleBill(null)
        setPendingPaymentKey('')
        setCustomerNote('')
        setNotice(`Direct Counter Sale completed (${bill.billNumber}) · Paid via ${paymentMode}.`)
      }
      await loadData()
    } catch (requestError) {
      if (bill) setPendingSaleBill(bill)
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleStatusUpdate(orderId, status) {
    setError('')
    setNotice('')
    try {
      const { data } = await api.patch(`/orders/${orderId}/status`, { status })
      setNotice(`Order ${data.order.orderNumber} marked ${status}.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleAttachOrder(order, fallbackTabId = '') {
    const billId = attachChoices[order.id] ?? fallbackTabId
    if (!billId) {
      setError('Select a Group Tab to attach this order to.')
      return
    }
    setError('')
    setNotice('')
    try {
      const { data } = await api.post(`/orders/${order.id}/attach-bill`, { billId })
      setNotice(`Order ${data.order.orderNumber} attached to ${data.bill.billNumber}.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Food &amp; Beverage Menu POS ({products.filter((product) => product.isActive && product.counterOrderEnabled).length})</h1>
          <p className="mt-1 text-sm text-slate-400">Energy drinks, snacks, hot food, and live stock tracking</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400"
            onClick={() => setSaleOpen(true)}
            type="button"
          >
            <ShoppingBag size={16} /> Direct Counter Sale
          </button>
          {user?.role === 'ADMIN' && (
            <Link
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#131820] px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800"
              to="/catalog"
            >
              <Plus size={16} /> Add Menu Item
            </Link>
          )}
          <button
            aria-label="Print menu"
            className="grid size-10 place-items-center rounded-xl border border-slate-700 bg-[#131820] text-slate-300 hover:bg-slate-800"
            onClick={() => window.print()}
            type="button"
          >
            <Printer size={16} />
          </button>
          <Link
            aria-label="Table QR codes"
            className="grid size-10 place-items-center rounded-xl border border-slate-700 bg-[#131820] text-emerald-400 hover:bg-slate-800"
            to="/qr-management"
          >
            <QrCode size={16} />
          </Link>
        </div>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">{notice}</p>}

      <section className="rounded-2xl border border-slate-800 bg-[#131820] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${selectedCategoryId === 'ALL' ? 'bg-amber-500 text-slate-950' : 'border border-slate-700 text-slate-300'}`}
              onClick={() => setSelectedCategoryId('ALL')}
              type="button"
            >
              All
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${selectedCategoryId === cat.id ? 'bg-amber-500 text-slate-950' : 'border border-slate-700 text-slate-300'}`}
                onClick={() => setSelectedCategoryId(cat.id)}
                type="button"
              >
                {cat.name}
              </button>
            ))}
          </div>
          <label className="relative block w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
            <input
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] py-2 pl-9 pr-3.5 text-sm text-white"
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search menu…"
              value={search}
            />
          </label>
        </div>

          {loading ? (
            <p className="text-sm text-slate-400">Loading products…</p>
          ) : visibleProducts.length ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {visibleProducts.map((product) => {
                const qty = cart[product.id] || 0
                const outOfStock = product.stockTracked && product.stockQuantity <= 0
                return (
                  <article
                    key={product.id}
                    className="rounded-2xl border border-slate-800 bg-[#0b0f15] p-3.5"
                  >
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <span className="rounded-md border border-slate-800 px-2 py-1 font-mono text-[10px] text-slate-400">{product.sku || 'MENU'}</span>
                      <span className="truncate text-xs font-semibold text-amber-400">{product.category?.name}</span>
                    </div>
                    <h3 className="truncate border-b border-slate-800 pb-3 text-sm font-bold text-white">{product.name}</h3>
                    <div className="mt-3 flex items-end justify-between gap-2">
                      <div>
                        <span className="block text-[10px] uppercase tracking-wide text-slate-500">Price</span>
                        <span className="font-bold text-white">{formatCurrency(product.price)}</span>
                      </div>
                      <div className="text-right">
                        <span className="block text-[10px] uppercase tracking-wide text-slate-500">Stock</span>
                        <span className={`font-mono text-xs font-bold ${outOfStock ? 'text-rose-400' : 'text-emerald-400'}`}>
                          {product.stockTracked ? `${product.stockQuantity} units` : 'Untracked'}
                        </span>
                      </div>
                    </div>
                    <button
                      className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 py-1.5 text-xs font-semibold text-slate-200 hover:border-emerald-500 hover:text-emerald-300 disabled:opacity-40"
                      disabled={outOfStock || (product.stockTracked && qty >= product.stockQuantity)}
                      onClick={() => changeQty(product, 1)}
                      type="button"
                    >
                      <Plus size={14} /> {qty ? `${qty} in sale · Add one` : 'Add to sale'}
                    </button>
                  </article>
                )
              })}
            </div>
          ) : (
            <p className="rounded-xl border border-slate-800 bg-[#0b0f15] p-8 text-center text-sm text-slate-400">
              No menu items match this category or search.
            </p>
          )}
      </section>

      <section className="rounded-2xl border border-slate-800 bg-[#131820] p-5">
        <h2 className="mb-4 text-base font-semibold text-white">Incoming QR &amp; Counter Orders Queue</h2>
        <div className="space-y-3">
          {orders.map((order) => {
            const actions = NEXT_STATUS[order.status] || []
            const linkedBill = order.attachedTab || order.bill
            const matchingTab = order.tableId
              ? openTabs.find((b) => b.tableId === order.tableId)
              : null

            return (
              <div
                key={order.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#0b0f15] p-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-white">{order.orderNumber}</span>
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(order.status)}`}>
                      {order.status}
                    </span>
                    {(order.table?.name || order.reference) && (
                      <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-semibold text-amber-300">
                        {order.table?.name || order.reference}
                      </span>
                    )}
                    <span className="text-xs text-slate-400">{formatDateTime(order.createdAt)}</span>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-200">
                    {order.items.map((i) => `${i.productName} ×${i.quantity}`).join(', ')}
                  </p>
                  {order.customerNote && <p className="mt-1 text-xs text-amber-300">Note: {order.customerNote}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {linkedBill ? (
                    <Link
                      className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-slate-800"
                      to={`/bills?bill=${linkedBill.id}`}
                    >
                      Tab: {linkedBill.billNumber} ({linkedBill.status})
                    </Link>
                  ) : order.status !== 'CANCELLED' && (
                    <div className="flex items-center gap-1.5">
                      <select
                        className="rounded-xl border border-slate-700 bg-[#131820] px-2.5 py-2 text-xs text-white"
                        onChange={(e) => setAttachChoices((prev) => ({ ...prev, [order.id]: e.target.value }))}
                        value={attachChoices[order.id] ?? matchingTab?.id ?? ''}
                      >
                        <option value="">Attach to Tab…</option>
                        {openTabs.map((tab) => (
                          <option key={tab.id} value={tab.id}>
                            {tab.tabName || tab.billNumber}
                          </option>
                        ))}
                      </select>
                      <button
                        className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                        onClick={() => handleAttachOrder(order, matchingTab?.id || '')}
                        type="button"
                      >
                        Attach
                      </button>
                    </div>
                  )}

                  {actions.map((nextStatus) => (
                    <button
                      key={nextStatus}
                      className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
                        nextStatus === 'CANCELLED'
                          ? 'border border-rose-500/40 text-rose-300 hover:bg-rose-500/10'
                          : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                      }`}
                      onClick={() => handleStatusUpdate(order.id, nextStatus)}
                      type="button"
                    >
                      {nextStatus === 'READY' && !linkedBill ? 'Mark Ready & Bill' : `Mark ${nextStatus}`}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {saleOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-3 sm:p-6">
          <div
            aria-labelledby="counter-sale-title"
            aria-modal="true"
            className="grid h-[92vh] max-h-[960px] w-full max-w-6xl overflow-hidden rounded-2xl border border-amber-500/30 bg-[#0b0f15] shadow-2xl lg:grid-cols-[minmax(0,1.7fr)_minmax(300px,0.8fr)]"
            role="dialog"
          >
            <section className="flex min-h-0 flex-col border-b border-slate-800 lg:border-b-0 lg:border-r">
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
                <div>
                  <h2 className="text-sm font-bold text-white" id="counter-sale-title">DIRECT COUNTER POS SALE</h2>
                  <p className="text-xs text-slate-400">Select items and collect payment</p>
                </div>
                {!pendingSaleBill && (
                  <button
                    aria-label="Close direct counter sale"
                    className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
                    onClick={() => setSaleOpen(false)}
                    type="button"
                  >
                    <X size={18} />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 p-3">
                <label className="relative min-w-[180px] flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={15} />
                  <input
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] py-2 pl-9 pr-3 text-xs text-white"
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search menu…"
                    value={search}
                  />
                </label>
                <div className="flex max-w-full gap-1.5 overflow-x-auto">
                  <button
                    className={`whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-semibold ${selectedCategoryId === 'ALL' ? 'bg-amber-100 text-amber-700' : 'border border-slate-700 text-slate-300'}`}
                    onClick={() => setSelectedCategoryId('ALL')}
                    type="button"
                  >
                    All
                  </button>
                  {categories.map((category) => (
                    <button
                      key={category.id}
                      className={`whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-semibold ${selectedCategoryId === category.id ? 'bg-amber-100 text-amber-700' : 'border border-slate-700 text-slate-300'}`}
                      onClick={() => setSelectedCategoryId(category.id)}
                      type="button"
                    >
                      {category.name}
                    </button>
                  ))}
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-3">
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {visibleProducts.map((product) => {
                    const quantity = cart[product.id] || 0
                    const outOfStock = product.stockTracked && product.stockQuantity <= 0
                    return (
                      <button
                        key={product.id}
                        className="rounded-xl border border-slate-800 bg-[#111827] p-2.5 text-left hover:border-amber-500/60 disabled:opacity-40"
                        disabled={submitting || Boolean(pendingSaleBill) || outOfStock || (product.stockTracked && quantity >= product.stockQuantity)}
                        onClick={() => changeQty(product, 1)}
                        type="button"
                      >
                        <span className="block truncate text-xs font-semibold text-white">{product.name}</span>
                        <span className="mt-1 flex justify-between text-[10px] text-slate-400">
                          <span className="text-amber-400">{formatCurrency(product.price)}</span>
                          <span>{product.stockTracked ? `${product.stockQuantity} left` : 'Untracked'}</span>
                        </span>
                        {quantity > 0 && <span className="mt-2 block rounded bg-amber-100 px-2 py-1 text-center text-[10px] font-bold text-amber-700">{quantity} in sale</span>}
                      </button>
                    )
                  })}
                </div>
              </div>
            </section>

            <form className="flex min-h-0 flex-col bg-[#070b15]" onSubmit={handleCounterCheckout}>
              <div className="border-b border-slate-800 p-4">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-300">Order Summary ({cartEntries.length} items)</h3>
              </div>
              {pendingSaleBill && (
                <p className="mx-4 mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                  Bill {pendingSaleBill.billNumber} is created but payment is not confirmed. Retry payment below; a duplicate sale will not be created.
                </p>
              )}
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
                {cartEntries.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">Choose menu items to start a sale.</p>
                ) : cartEntries.map(({ product, quantity }) => (
                  <div key={product.id} className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-slate-200">{product.name}</p>
                      <p className="text-[10px] text-slate-500">{formatCurrency(product.price)} × {quantity}</p>
                    </div>
                    <span className="font-semibold text-white">{formatCurrency(Number(product.price) * quantity)}</span>
                    {!pendingSaleBill && (
                      <button
                        aria-label={`Remove one ${product.name}`}
                        className="rounded p-1 text-rose-400 hover:bg-rose-500/10"
                        onClick={() => changeQty(product, -1)}
                        type="button"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                ))}
                <div className="space-y-1.5 border-t border-slate-800 pt-3 text-xs">
                  <div className="flex justify-between text-slate-400"><span>Subtotal</span><span>{formatCurrency(cartTotal)}</span></div>
                  <div className="flex justify-between text-base font-extrabold text-cyan-300"><span>TOTAL</span><span>{formatCurrency(cartTotal)}</span></div>
                </div>
              </div>
              <div className="space-y-3 border-t border-slate-800 p-4">
                <label className="block">
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Sell to</span>
                  <select
                    className="w-full rounded-lg border border-slate-700 bg-[#111827] px-2.5 py-2 text-xs text-white"
                    disabled={Boolean(pendingSaleBill)}
                    onChange={(e) => setSelectedBillId(e.target.value)}
                    value={selectedBillId}
                  >
                    <option value="">Direct Counter Sale</option>
                    {openTabs.map((tab) => (
                      <option key={tab.id} value={tab.id}>{tab.tabName || tab.billNumber} ({formatCurrency(tab.total)})</option>
                    ))}
                  </select>
                </label>
                {!selectedBillId && (
                  <div>
                    <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Payment Method</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        ['UPI', 'UPI', Smartphone],
                        ['CASH', 'Cash', Banknote],
                        ['CREDIT_CARD', 'Card', CreditCard],
                      ].map(([method, label, Icon]) => (
                        <button
                          key={method}
                          className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-2 text-[10px] font-semibold ${paymentMode === method ? 'border-cyan-400 bg-cyan-400/15 text-cyan-200' : 'border-slate-700 text-slate-300'}`}
                          onClick={() => setPaymentMode(method)}
                          type="button"
                        >
                          <Icon size={13} /> {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {!pendingSaleBill && !selectedBillId && (
                  <input
                    className="w-full rounded-lg border border-slate-700 bg-[#111827] px-2.5 py-2 text-xs text-white"
                    onChange={(e) => setCustomerNote(e.target.value)}
                    placeholder="Optional note…"
                    value={customerNote}
                  />
                )}
                {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
                <button
                  className="w-full rounded-lg bg-emerald-500 px-3 py-3 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                  disabled={submitting || cartEntries.length === 0}
                  type="submit"
                >
                  {submitting
                    ? 'Processing…'
                    : selectedBillId
                      ? 'Add Items to Tab'
                      : pendingSaleBill
                        ? `Retry Payment (${formatCurrency(Math.max(0, Number(pendingSaleBill.total) - Number(pendingSaleBill.amountPaid)))})`
                        : `Complete Sale (${formatCurrency(cartTotal)})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
