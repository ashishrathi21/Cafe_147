import { CheckCircle2, Coffee, Leaf, Minus, Plus, ShoppingBag, Star, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency } from '../../lib/format'

function ProductImage({ src, alt }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) {
    return (
      <div className="grid h-36 w-full place-items-center rounded-xl bg-gradient-to-br from-slate-800 to-slate-900 text-slate-500">
        <Coffee size={32} />
      </div>
    )
  }
  return (
    <img
      alt={alt}
      className="h-36 w-full rounded-xl object-cover"
      loading="lazy"
      onError={() => setFailed(true)}
      src={src}
    />
  )
}

export default function QrOrderPage() {
  const [searchParams] = useSearchParams()
  const tableCode = searchParams.get('table') || ''
  const [businessName, setBusinessName] = useState('Cafe 147')
  const [table, setTable] = useState(null)
  const [categories, setCategories] = useState([])
  const [products, setProducts] = useState([])
  const [cart, setCart] = useState({})
  const [customerNote, setCustomerNote] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState('ALL')
  const [cartOpen, setCartOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [confirmedOrder, setConfirmedOrder] = useState(null)

  useEffect(() => {
    const query = tableCode ? `?table=${encodeURIComponent(tableCode)}` : ''
    api.get(`/public/menu${query}`)
      .then(({ data }) => {
        setBusinessName(data.businessName || 'Cafe 147')
        setTable(data.table || null)
        setCategories(data.categories || [])
        setProducts(data.products || [])
        setError('')
      })
      .catch((requestError) => setError(getErrorMessage(requestError)))
      .finally(() => setLoading(false))
  }, [tableCode])

  function changeQuantity(product, delta) {
    setCart((previous) => {
      const maxStock = product.stockTracked ? product.stockQuantity : 99
      const quantity = Math.min(maxStock, Math.max(0, (previous[product.id] || 0) + delta))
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

  const visibleProducts = selectedCategoryId === 'ALL'
    ? products
    : products.filter((product) => product.categoryId === selectedCategoryId)

  async function handleSubmit(event) {
    event.preventDefault()
    if (!cartItems.length) return
    setSubmitting(true)
    setError('')
    try {
      const { data } = await api.post('/public/orders', {
        tableCode: table?.code || tableCode || null,
        customerNote: customerNote.trim() || null,
        items: cartItems.map(({ product, quantity }) => ({ productId: product.id, quantity })),
      })
      setConfirmedOrder(data.order)
      setCart({})
      setCustomerNote('')
      setCartOpen(false)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="app-page-surface min-h-screen pb-28 text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-[#10151d]/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3.5">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-xl bg-emerald-500 text-sm font-black text-slate-950">
              147
            </div>
            <div>
              <p className="text-base font-bold text-white">{businessName}</p>
              <p className="text-xs text-slate-400">Customer Table Menu</p>
            </div>
          </div>
          {table ? (
            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-semibold text-emerald-300">
              {table.name}
            </span>
          ) : (
            <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300">
              Counter Menu
            </span>
          )}
        </div>
      </header>

      <div className="mx-auto max-w-2xl px-4 py-5">
        {error && (
          <p role="alert" className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
            {error}
          </p>
        )}

        {confirmedOrder && (
          <section className="mb-6 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 shrink-0 text-emerald-400" size={22} />
              <div>
                <h2 className="text-base font-bold text-white">Order Sent to Kitchen</h2>
                <p className="mt-1 text-sm text-emerald-200">
                  Order <strong>{confirmedOrder.orderNumber}</strong>
                  {table ? ` for ${table.name}` : ''} has been received. Your order will be added to your table tab or collected at the counter.
                </p>
              </div>
            </div>
          </section>
        )}

        {!loading && !error && (
          <>
            <nav aria-label="Menu categories" className="mb-5 flex gap-2 overflow-x-auto pb-1">
              <button
                className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${
                  selectedCategoryId === 'ALL'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'border border-slate-700 bg-[#131820] text-slate-300'
                }`}
                onClick={() => setSelectedCategoryId('ALL')}
                type="button"
              >
                All Items
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${
                    selectedCategoryId === cat.id
                      ? 'bg-emerald-500 text-slate-950'
                      : 'border border-slate-700 bg-[#131820] text-slate-300'
                  }`}
                  onClick={() => setSelectedCategoryId(cat.id)}
                  type="button"
                >
                  {cat.name}
                </button>
              ))}
            </nav>

            {visibleProducts.length === 0 ? (
              <p className="rounded-2xl border border-slate-800 bg-[#131820] p-8 text-center text-sm text-slate-400">
                No menu items available right now. Please ask at the counter.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {visibleProducts.map((product) => {
                  const quantity = cart[product.id] || 0
                  return (
                    <article
                      key={product.id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#131820] p-4"
                    >
                      <div>
                        <ProductImage alt={product.name} src={product.imageUrl} />
                        <div className="mt-3 flex items-start justify-between gap-2">
                          <div>
                            <h2 className="text-base font-bold text-white">{product.name}</h2>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <span className="text-xs text-slate-400">{product.category?.name}</span>
                              {product.isVeg && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                                  <Leaf size={11} /> Veg
                                </span>
                              )}
                              {product.isSpecial && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                                  <Star size={11} /> Today&apos;s Special
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="shrink-0 text-base font-bold text-emerald-400">
                            {formatCurrency(product.price)}
                          </span>
                        </div>
                        {product.description && (
                          <p className="mt-2 text-sm text-slate-400">{product.description}</p>
                        )}
                      </div>

                      <div className="mt-4">
                        {quantity > 0 ? (
                          <div className="flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2">
                            <button
                              aria-label={`Remove one ${product.name}`}
                              className="grid size-9 place-items-center rounded-lg bg-slate-800 text-white"
                              onClick={() => changeQuantity(product, -1)}
                              type="button"
                            >
                              <Minus size={16} />
                            </button>
                            <span className="text-base font-bold text-white">{quantity}</span>
                            <button
                              aria-label={`Add one ${product.name}`}
                              className="grid size-9 place-items-center rounded-lg bg-emerald-500 text-slate-950 disabled:opacity-40"
                              disabled={product.stockTracked && quantity >= product.stockQuantity}
                              onClick={() => changeQuantity(product, 1)}
                              type="button"
                            >
                              <Plus size={16} />
                            </button>
                          </div>
                        ) : (
                          <button
                            className="w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
                            onClick={() => changeQuantity(product, 1)}
                            type="button"
                          >
                            Add to Cart
                          </button>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </>
        )}

        {loading && <p className="text-sm text-slate-400">Loading table menu…</p>}
      </div>

      {itemCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800 bg-[#10151d]/95 p-4 backdrop-blur">
          <button
            className="mx-auto flex w-full max-w-2xl items-center justify-between rounded-xl bg-emerald-500 px-5 py-3.5 text-base font-bold text-slate-950 shadow-lg"
            onClick={() => setCartOpen(true)}
            type="button"
          >
            <span className="flex items-center gap-2">
              <ShoppingBag size={19} />
              {itemCount} {itemCount === 1 ? 'item' : 'items'}
            </span>
            <span>Review Order · {formatCurrency(total)}</span>
          </button>
        </div>
      )}

      {cartOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/75 p-4 sm:items-center">
          <form
            className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-700 bg-[#131820] p-6"
            onSubmit={handleSubmit}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">
                Your Order {table ? `· ${table.name}` : ''}
              </h2>
              <button
                aria-label="Close cart"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800"
                onClick={() => setCartOpen(false)}
                type="button"
              >
                <X size={20} />
              </button>
            </div>

            <div className="max-h-60 space-y-2.5 overflow-y-auto border-y border-slate-800 py-3">
              {cartItems.map(({ product, quantity }) => (
                <div key={product.id} className="flex items-center justify-between text-sm">
                  <span className="text-slate-200">{product.name} × {quantity}</span>
                  <span className="font-semibold text-white">{formatCurrency(Number(product.price) * quantity)}</span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between text-base font-bold text-white">
              <span>Order Total</span>
              <span className="text-emerald-400">{formatCurrency(total)}</span>
            </div>

            <textarea
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
              maxLength="300"
              onChange={(e) => setCustomerNote(e.target.value)}
              placeholder="Optional cooking / serving instructions…"
              rows="2"
              value={customerNote}
            />

            <button
              className="w-full rounded-xl bg-emerald-500 px-5 py-3.5 text-base font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              disabled={submitting}
              type="submit"
            >
              {submitting ? 'Placing Order…' : 'Place Order'}
            </button>
          </form>
        </div>
      )}
    </main>
  )
}
