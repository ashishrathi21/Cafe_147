import { AlertTriangle, Boxes, History, PlusCircle } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api, getErrorMessage } from '../auth/api'
import { formatDateTime } from '../../lib/format'

export default function InventoryPage() {
  const [products, setProducts] = useState([])
  const [movements, setMovements] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [form, setForm] = useState({
    productId: '',
    type: 'STOCK_ADDITION',
    quantity: '',
    reason: '',
    supplierNote: '',
  })

  const loadData = useCallback(async () => {
    try {
      const [prodRes, movRes] = await Promise.all([
        api.get('/catalog/products?active=true'),
        api.get('/inventory/movements'),
      ])
      setProducts(prodRes.data.products)
      setMovements(movRes.data.movements)
      if (prodRes.data.products.length) {
        setForm((prev) => (
          prev.productId ? prev : { ...prev, productId: prodRes.data.products[0].id }
        ))
      }
      setError('')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    Promise.resolve().then(loadData)
  }, [loadData])

  async function handleAdjustStock(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    try {
      const { data } = await api.post('/inventory/adjust', {
        productId: form.productId,
        type: form.type,
        quantity: Number(form.quantity),
        reason: form.reason.trim(),
        supplierNote: form.supplierNote.trim() || null,
      })
      setForm((prev) => ({ ...prev, quantity: '', reason: '', supplierNote: '' }))
      setNotice(`Updated stock for ${data.product.name} → ${data.product.stockQuantity} units.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  const lowStockCount = products.filter((p) => p.stockTracked && p.stockQuantity <= p.lowStockThreshold).length

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Inventory Management</h1>
          <p className="mt-1 text-sm text-slate-400">
            Track current stock, record restocks or damaged stock, and audit every inventory movement
          </p>
        </div>
        {lowStockCount > 0 && (
          <span className="inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/15 px-4 py-1.5 text-sm font-semibold text-amber-300">
            <AlertTriangle size={16} /> {lowStockCount} Low Stock Item(s)
          </span>
        )}
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">{notice}</p>}

      <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
        <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-white">
          <PlusCircle size={18} className="text-emerald-400" />
          Record Stock Movement
        </h2>
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={handleAdjustStock}>
          <select
            className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
            onChange={(e) => setForm((p) => ({ ...p, productId: e.target.value }))}
            required
            value={form.productId}
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.stockQuantity})</option>
            ))}
          </select>

          <select
            className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
            onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}
            value={form.type}
          >
            <option value="STOCK_ADDITION">Restock (+)</option>
            <option value="DAMAGED">Damaged / Spoiled (-)</option>
            <option value="STOCK_DEDUCTION">Manual Deduction (-)</option>
            <option value="MANUAL_ADJUSTMENT">Adjustment (+/-)</option>
          </select>

          <input
            className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
            onChange={(e) => setForm((p) => ({ ...p, quantity: e.target.value }))}
            placeholder="Quantity"
            required
            type="number"
            value={form.quantity}
          />

          <input
            className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
            minLength="3"
            onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
            placeholder="Reason (required)"
            required
            value={form.reason}
          />

          <div className="flex gap-2">
            <input
              className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-2.5 text-sm text-white"
              onChange={(e) => setForm((p) => ({ ...p, supplierNote: e.target.value }))}
              placeholder="Supplier note"
              value={form.supplierNote}
            />
            <button className="rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400" type="submit">
              Apply
            </button>
          </div>
        </form>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
          <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-white">
            <Boxes size={18} className="text-emerald-400" />
            Current Stock Levels
          </h2>
          {loading ? (
            <p className="text-sm text-slate-400">Loading inventory…</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                  <tr>
                    <th className="py-2.5 pr-3">Product</th>
                    <th className="py-2.5 pr-3">Category</th>
                    <th className="py-2.5 pr-3 text-right">Stock</th>
                    <th className="py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {products.map((product) => {
                    const isLow = product.stockTracked && product.stockQuantity <= product.lowStockThreshold
                    return (
                      <tr key={product.id}>
                        <td className="py-3 pr-3 font-semibold text-white">{product.name}</td>
                        <td className="py-3 pr-3 text-slate-400">{product.category?.name}</td>
                        <td className="py-3 pr-3 text-right font-bold text-white">{product.stockQuantity}</td>
                        <td className="py-3 text-right">
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            !product.stockTracked
                              ? 'bg-slate-800 text-slate-400'
                              : isLow
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-emerald-500/15 text-emerald-300'
                          }`}>
                            {!product.stockTracked ? 'Untracked' : isLow ? `Low (≤${product.lowStockThreshold})` : 'Healthy'}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
          <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-white">
            <History size={18} className="text-blue-400" />
            Stock Movement Audit Log
          </h2>
          <div className="max-h-[480px] space-y-2.5 overflow-y-auto pr-1">
            {movements.length === 0 ? (
              <p className="text-sm text-slate-400">No stock movements recorded yet.</p>
            ) : movements.map((mov) => (
              <div key={mov.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0b0f15] px-4 py-3 text-sm">
                <div>
                  <p className="font-semibold text-white">
                    {mov.product?.name} · <span className="text-xs text-slate-400">{mov.type}</span>
                  </p>
                  <p className="text-xs text-slate-400">
                    {mov.reason || '—'} {mov.supplierNote ? `(${mov.supplierNote})` : ''}
                  </p>
                  <p className="text-xs text-slate-500">{formatDateTime(mov.createdAt)}</p>
                </div>
                <div className="text-right">
                  <p className={`font-bold ${mov.quantity > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {mov.quantity > 0 ? `+${mov.quantity}` : mov.quantity}
                  </p>
                  <p className="text-xs text-slate-400">Bal: {mov.balanceAfter}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
