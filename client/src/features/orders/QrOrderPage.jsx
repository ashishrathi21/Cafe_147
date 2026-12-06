import { useEffect, useState } from 'react'
import { ArrowLeft, Minus, Plus, ShoppingBag, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency } from '../../lib/format'

const CATEGORY_LABELS = {
  FOOD: 'Food',
  BEVERAGE: 'Beverages',
  CIGARETTE: 'Cigarettes',
  OTHER: 'Snacks',
}

function getCategoryKey(product) {
  return product.category?.type || product.category?.name || 'OTHER'
}

function OrderCart({ cartItems, total, reference, setReference, customerNote, setCustomerNote, onSubmit, submitting, onClose, className = '' }) {
  return (
    <aside className={`rounded-xl border border-slate-200 bg-white p-4 ${className}`} onClick={(event) => event.stopPropagation()}>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <ShoppingBag className="text-emerald-700" size={16} />
          Your cart
        </h2>
        {onClose && (
          <button aria-label="Close cart" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" onClick={onClose} type="button">
            <X size={17} />
          </button>
        )}
      </div>
      <form className="space-y-3" onSubmit={onSubmit}>
        {cartItems.length === 0 ? (
          <p className="rounded-lg bg-slate-50 p-4 text-center text-xs text-slate-500">Your cart is empty.</p>
        ) : (
          <div className="space-y-2 border-b border-slate-200 pb-3">
            {cartItems.map(({ product, quantity }) => (
              <div className="flex justify-between gap-3 text-xs" key={product.id}>
                <span className="text-slate-600">{product.name} × {quantity}</span>
                <span className="shrink-0 font-semibold text-slate-900">{formatCurrency(Number(product.price) * quantity)}</span>
              </div>
            ))}
            <div className="flex justify-between pt-1 text-sm font-semibold text-slate-900">
              <span>Total</span>
              <span>{formatCurrency(total)}</span>
            </div>
          </div>
        )}
        <input
          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
          maxLength="80"
          onChange={(event) => setReference(event.target.value)}
          placeholder="Table / name (optional)"
          value={reference}
        />
        <textarea
          className="w-full resize-y rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
          maxLength="300"
          onChange={(event) => setCustomerNote(event.target.value)}
          placeholder="Special instructions (optional)"
          rows="2"
          value={customerNote}
        />
        <button
          className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={submitting || !cartItems.length}
          type="submit"
        >
          {submitting ? 'Sending order…' : 'Place order'}
        </button>
        <p className="text-center text-[10px] text-slate-500">Payment is collected at the counter.</p>
      </form>
    </aside>
  )
}

export default function QrOrderPage() {
  const [searchParams] = useSearchParams()
  const initialReference = searchParams.get('table') || searchParams.get('reference') || ''
  const [products, setProducts] = useState([])
  const [cart, setCart] = useState({})
  const [reference, setReference] = useState(initialReference)
  const [customerNote, setCustomerNote] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('ALL')
  const [cartOpen, setCartOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState('')

  useEffect(() => {
    api.get('/public/menu')
      .then(({ data }) => setProducts(data.products))
      .catch((requestError) => setError(getErrorMessage(requestError)))
      .finally(() => setLoading(false))
  }, [])

  function changeQuantity(product, delta) {
    setCart((previous) => {
      const quantity = Math.min(product.stockQuantity, Math.max(0, (previous[product.id] || 0) + delta))
      const next = { ...previous }
      if (quantity) next[product.id] = quantity
      else delete next[product.id]
      return next
    })
  }

  const cartItems = Object.entries(cart)
    .map(([id, quantity]) => ({ product: products.find((item) => item.id === id), quantity }))
    .filter((item) => item.product)
  const itemCount = cartItems.reduce((sum, item) => sum + item.quantity, 0)
  const total = cartItems.reduce((sum, item) => sum + Number(item.product.price) * item.quantity, 0)
  const availableCategories = [...new Set(products.map(getCategoryKey))]
  const categories = [
    ['ALL', 'All'],
    ...availableCategories.map((type) => [
      type,
      CATEGORY_LABELS[type] || products.find((product) => getCategoryKey(product) === type)?.category?.name || type,
    ]),
  ]
  const visibleProducts = selectedCategory === 'ALL'
    ? products
    : products.filter((product) => getCategoryKey(product) === selectedCategory)

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setConfirmation('')
    try {
      const { data } = await api.post('/public/orders', {
        reference: reference.trim() || null,
        customerNote: customerNote.trim() || null,
        items: cartItems.map(({ product, quantity }) => ({ productId: product.id, quantity })),
      })
      setConfirmation(`Order ${data.order.orderNumber} is in. Please pay at the counter after your order is ready.`)
      setCart({})
      setReference(initialReference)
      setCustomerNote('')
      setCartOpen(false)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 pb-20 sm:pb-6">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-xl items-center justify-between px-3 py-2">
          <div className="flex items-center gap-2.5">
            <div className="grid size-7 place-items-center rounded-md border border-emerald-700 bg-emerald-50 text-[9px] font-black text-emerald-800">147</div>
            <div>
              <p className="text-[10px] font-semibold text-slate-900">Cafe 147</p>
              <p className="text-[8px] text-slate-500">Table Menu</p>
            </div>
          </div>
          {initialReference ? (
            <span className="max-w-40 truncate rounded-full border border-amber-700 bg-amber-950 px-2 py-1 text-[8px] font-semibold text-amber-300">{initialReference}</span>
          ) : (
            <Link className="inline-flex items-center gap-1 text-[9px] font-medium text-slate-500 hover:text-slate-900" to="/">
              <ArrowLeft size={13} /> Staff sign in
            </Link>
          )}
        </div>
      </header>

      <div className="mx-auto grid max-w-xl gap-2 px-3 py-2 lg:grid-cols-[minmax(0,1fr)_260px]">
        <section>
          {error && <p role="alert" className="mb-2 rounded-md border border-rose-700 bg-rose-950/40 px-2.5 py-2 text-[9px] text-rose-300">{error}</p>}
          {confirmation && <p role="status" className="mb-2 rounded-md border border-emerald-700 bg-emerald-950/40 px-2.5 py-2 text-[9px] text-emerald-300">{confirmation}</p>}

          <nav aria-label="Menu categories" className="mb-2 flex gap-1 overflow-x-auto pb-1">
            {categories.map(([type, label]) => (
              <button
                aria-pressed={selectedCategory === type}
                className={`shrink-0 rounded-full border px-2.5 py-1 text-[8px] font-semibold transition ${
                  selectedCategory === type
                    ? 'border-emerald-700 bg-emerald-600 text-white'
                    : 'border-slate-200 bg-slate-100 text-slate-500 hover:text-slate-900'
                }`}
                key={type}
                onClick={() => setSelectedCategory(type)}
                type="button"
              >
                {label}
              </button>
            ))}
          </nav>

          {loading ? <p className="text-sm text-slate-500">Loading menu…</p> : visibleProducts.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">The menu is unavailable right now. Please order at the counter.</p>
          ) : (
            <div className="grid gap-1.5 sm:grid-cols-2">
              {visibleProducts.map((product) => {
                const quantity = cart[product.id] || 0
                return (
                  <article className="flex min-h-[58px] items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2" key={product.id}>
                    <div className="min-w-0">
                      <h2 className="truncate text-[9px] font-semibold text-slate-100">{product.name}</h2>
                      {product.description && <p className="mt-0.5 truncate text-[8px] text-slate-500">{product.description}</p>}
                      <div className="mt-1 flex items-center gap-1.5">
                        <p className="text-[9px] font-bold text-emerald-400">{formatCurrency(product.price)}</p>
                        <span className={`rounded-full px-1.5 py-0.5 text-[7px] font-semibold ${product.stockQuantity <= (product.lowStockThreshold || 0) ? 'bg-amber-950 text-amber-300' : 'bg-emerald-950 text-emerald-300'}`}>
                          {product.stockQuantity <= (product.lowStockThreshold || 0) ? `Low: ${product.stockQuantity}` : 'In stock'}
                        </span>
                      </div>
                    </div>
                    {quantity ? (
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          aria-label={`Remove one ${product.name}`}
                          className="grid size-6 place-items-center rounded bg-slate-200 text-slate-500 hover:text-slate-900"
                          onClick={() => changeQuantity(product, -1)}
                          type="button"
                        >
                          <Minus size={13} />
                        </button>
                        <span className="min-w-3 text-center text-[9px] font-semibold text-slate-100">{quantity}</span>
                        <button
                          aria-label={`Add one ${product.name}`}
                          className="grid size-6 place-items-center rounded bg-emerald-600 text-slate-950 disabled:opacity-40"
                          disabled={quantity >= product.stockQuantity}
                          onClick={() => changeQuantity(product, 1)}
                          type="button"
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                    ) : (
                      <button
                        aria-label={`Add ${product.name}`}
                        className="shrink-0 rounded-md bg-slate-200 px-2.5 py-1.5 text-[8px] font-semibold text-slate-500 hover:bg-emerald-950 hover:text-emerald-300"
                        disabled={product.stockQuantity <= 0}
                        onClick={() => changeQuantity(product, 1)}
                        type="button"
                      >
                        {product.stockQuantity <= 0 ? 'Unavailable' : 'Add'}
                      </button>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </section>

        <OrderCart
          cartItems={cartItems}
          className="hidden h-fit lg:sticky lg:top-20 lg:block"
          customerNote={customerNote}
          onSubmit={handleSubmit}
          reference={reference}
          setCustomerNote={setCustomerNote}
          setReference={setReference}
          submitting={submitting}
          total={total}
        />
      </div>

      <div       className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 p-2 backdrop-blur sm:hidden">
        <button
          className="mx-auto flex w-full max-w-[510px] items-center justify-between rounded-md bg-emerald-600 px-3 py-2 text-[9px] font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={itemCount === 0}
          onClick={() => setCartOpen(true)}
          type="button"
        >
          <span>{itemCount} {itemCount === 1 ? 'item' : 'items'} · {formatCurrency(total)}</span>
          <span>View cart</span>
        </button>
      </div>

      {cartOpen && (
        <div
          aria-label="Your order cart"
          aria-modal="true"
          className="fixed inset-0 z-40 flex items-end bg-black/70 p-3 sm:hidden"
          onClick={() => setCartOpen(false)}
          role="dialog"
        >
          <OrderCart
            cartItems={cartItems}
            className="max-h-[85vh] w-full overflow-y-auto"
            customerNote={customerNote}
            onClose={() => setCartOpen(false)}
            onSubmit={handleSubmit}
            reference={reference}
            setCustomerNote={setCustomerNote}
            setReference={setReference}
            submitting={submitting}
            total={total}
          />
        </div>
      )}
    </main>
  )
}
