import { useEffect, useState } from 'react'
import { ArrowLeft, Minus, Plus, ShoppingBag } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency } from '../../lib/format'

export default function QrOrderPage() {
  const [products, setProducts] = useState([])
  const [cart, setCart] = useState({})
  const [reference, setReference] = useState('')
  const [customerNote, setCustomerNote] = useState('')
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
  const total = cartItems.reduce((sum, item) => sum + Number(item.product.price) * item.quantity, 0)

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
      setReference('')
      setCustomerNote('')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  const groupedProducts = products.reduce((groups, product) => {
    const category = product.category?.name || 'Menu'
    if (!groups[category]) groups[category] = []
    groups[category].push(product)
    return groups
  }, {})

  return (
    <main className="min-h-screen bg-[#f5f7fb]">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <div>
            <p className="font-semibold text-slate-950">CAFE 147</p>
            <p className="text-xs text-slate-500">Gaming lounge & cafe</p>
          </div>
          <Link className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950" to="/">
            <ArrowLeft size={15} /> Staff sign in
          </Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_340px]">
        <section>
          <div className="mb-5">
            <h1 className="text-2xl font-semibold text-slate-950">Order from the menu</h1>
            <p className="mt-1 text-sm text-slate-500">Choose your items and send your order to the Cafe 147 team.</p>
          </div>
          {error && <p role="alert" className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
          {confirmation && <p role="status" className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{confirmation}</p>}

          {loading ? <p className="text-sm text-slate-500">Loading menu…</p> : products.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">The menu is unavailable right now. Please order at the counter.</p>
          ) : (
            <div className="space-y-6">
              {Object.entries(groupedProducts).map(([category, items]) => (
                <section key={category}>
                  <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">{category}</h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {items.map((product) => {
                      const quantity = cart[product.id] || 0
                      return (
                        <article className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" key={product.id}>
                          <div className="min-w-0">
                            <h3 className="truncate font-semibold text-slate-900">{product.name}</h3>
                            {product.description && <p className="mt-1 line-clamp-2 text-xs text-slate-500">{product.description}</p>}
                            <p className="mt-2 text-sm font-semibold text-slate-900">{formatCurrency(product.price)}</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <button aria-label={`Remove one ${product.name}`} className="grid size-8 place-items-center rounded-lg border border-slate-200 disabled:opacity-40" disabled={!quantity} onClick={() => changeQuantity(product, -1)} type="button"><Minus size={14} /></button>
                            <span className="w-5 text-center text-sm font-semibold">{quantity}</span>
                            <button aria-label={`Add one ${product.name}`} className="grid size-8 place-items-center rounded-lg bg-slate-950 text-white disabled:opacity-40" disabled={quantity >= product.stockQuantity} onClick={() => changeQuantity(product, 1)} type="button"><Plus size={14} /></button>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </section>

        <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-6">
          <h2 className="mb-4 flex items-center gap-2 font-semibold text-slate-900"><ShoppingBag size={18} className="text-amber-600" /> Your order</h2>
          <form className="space-y-4" onSubmit={handleSubmit}>
            {cartItems.length === 0 ? <p className="rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-500">Your cart is empty.</p> : (
              <div className="space-y-2 border-b border-slate-100 pb-4">
                {cartItems.map(({ product, quantity }) => (
                  <div className="flex justify-between gap-3 text-sm" key={product.id}>
                    <span className="text-slate-600">{product.name} × {quantity}</span>
                    <span className="font-medium text-slate-900">{formatCurrency(Number(product.price) * quantity)}</span>
                  </div>
                ))}
                <div className="flex justify-between pt-2 font-semibold text-slate-950"><span>Total</span><span>{formatCurrency(total)}</span></div>
              </div>
            )}
            <input className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" maxLength="80" onChange={(event) => setReference(event.target.value)} placeholder="Table / name (optional)" value={reference} />
            <textarea className="w-full resize-y rounded-xl border border-slate-200 px-3 py-2 text-sm" maxLength="300" onChange={(event) => setCustomerNote(event.target.value)} placeholder="Special instructions (optional)" rows="2" value={customerNote} />
            <button className="w-full rounded-xl bg-slate-950 px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50" disabled={submitting || !cartItems.length} type="submit">
              {submitting ? 'Sending order…' : 'Place order'}
            </button>
            <p className="text-center text-xs text-slate-400">Payment is collected at the counter.</p>
          </form>
        </aside>
      </div>
    </main>
  )
}
