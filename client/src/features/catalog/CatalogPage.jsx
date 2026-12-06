import { Package, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency } from '../../lib/format'

function fetchCatalogData() {
  return Promise.all([
    api.get('/catalog/categories'),
    api.get('/catalog/products'),
  ])
}

export default function CatalogPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const [categories, setCategories] = useState([])
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [newCategory, setNewCategory] = useState('')
  const [form, setForm] = useState({
    categoryId: '',
    name: '',
    sku: '',
    price: '',
    stockQuantity: '20',
    lowStockThreshold: '5',
    publicOrderEnabled: true,
  })

  async function loadData() {
    try {
      const [catRes, prodRes] = await fetchCatalogData()
      setCategories(catRes.data.categories)
      setProducts(prodRes.data.products)
      if (catRes.data.categories.length && !form.categoryId) {
        setForm((prev) => ({ ...prev, categoryId: catRes.data.categories[0].id }))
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
    fetchCatalogData()
      .then(([catRes, prodRes]) => {
        if (!active) return
        setCategories(catRes.data.categories)
        setProducts(prodRes.data.products)
        setForm((previous) => ({
          ...previous,
          categoryId: previous.categoryId || catRes.data.categories[0]?.id || '',
        }))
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

  async function handleAddCategory(event) {
    event.preventDefault()
    if (!newCategory.trim()) return
    setError('')
    try {
      await api.post('/catalog/categories', { name: newCategory.trim() })
      setNewCategory('')
      setNotice('Category created.')
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleAddProduct(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    try {
      await api.post('/catalog/products', {
        ...form,
        price: Number(form.price),
        stockQuantity: Number(form.stockQuantity),
        lowStockThreshold: Number(form.lowStockThreshold),
      })
      setForm((prev) => ({ ...prev, name: '', sku: '', price: '' }))
      setNotice('Product added to catalog.')
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function adjustStock(product, delta) {
    setError('')
    try {
      await api.patch(`/catalog/products/${product.id}`, {
        stockQuantity: Math.max(0, product.stockQuantity + delta),
      })
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function togglePublicOrder(product) {
    setError('')
    try {
      await api.patch(`/catalog/products/${product.id}`, {
        publicOrderEnabled: !product.publicOrderEnabled,
      })
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-950">Catalog & Inventory</h1>
        <p className="text-sm text-slate-500">Manage food, beverages, snacks, stock thresholds, and QR menu visibility</p>
      </div>

      {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

      {isAdmin && (
        <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="mb-3 text-base font-semibold text-slate-900">Categories</h2>
            <form className="flex gap-2" onSubmit={handleAddCategory}>
              <input
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm"
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="New category…"
                value={newCategory}
              />
              <button className="rounded-xl bg-slate-950 px-3.5 py-2 text-sm font-semibold text-white" type="submit">
                Add
              </button>
            </form>
            <div className="mt-4 flex flex-wrap gap-2">
              {categories.map((cat) => (
                <span key={cat.id} className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
                  {cat.name} ({cat._count?.products || 0})
                </span>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900">
              <Plus size={17} /> Add Product
            </h2>
            <form className="grid gap-3 sm:grid-cols-3" onSubmit={handleAddProduct}>
              <select
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                onChange={(e) => setForm((p) => ({ ...p, categoryId: e.target.value }))}
                value={form.categoryId}
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
              <input
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Product name"
                required
                value={form.name}
              />
              <input
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                onChange={(e) => setForm((p) => ({ ...p, sku: e.target.value }))}
                placeholder="SKU (optional)"
                value={form.sku}
              />
              <input
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                min="1"
                onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
                placeholder="Price (₹)"
                required
                step="0.5"
                type="number"
                value={form.price}
              />
              <input
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                min="0"
                onChange={(e) => setForm((p) => ({ ...p, stockQuantity: e.target.value }))}
                placeholder="Initial stock"
                required
                type="number"
                value={form.stockQuantity}
              />
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    checked={form.publicOrderEnabled}
                    onChange={(e) => setForm((p) => ({ ...p, publicOrderEnabled: e.target.checked }))}
                    type="checkbox"
                  />
                  QR Menu
                </label>
                <button className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white" type="submit">
                  Save
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-slate-900">
          <Package size={18} className="text-amber-600" />
          Products ({products.length})
        </h2>
        {loading ? (
          <p className="text-sm text-slate-500">Loading catalog…</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Item</th>
                  <th className="py-2 pr-4">Category</th>
                  <th className="py-2 pr-4">Price</th>
                  <th className="py-2 pr-4">Stock</th>
                  <th className="py-2">QR Menu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((product) => {
                  const isLow = product.stockQuantity <= product.lowStockThreshold
                  return (
                    <tr key={product.id}>
                      <td className="py-3 pr-4 font-medium text-slate-900">{product.name}</td>
                      <td className="py-3 pr-4 text-slate-600">{product.category?.name}</td>
                      <td className="py-3 pr-4 font-semibold text-slate-900">{formatCurrency(product.price)}</td>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              isLow ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {product.stockQuantity}
                          </span>
                          {isAdmin && (
                            <>
                              <button
                                className="rounded border border-slate-200 px-2 py-0.5 text-xs hover:bg-slate-50"
                                onClick={() => adjustStock(product, 5)}
                                type="button"
                              >
                                +5
                              </button>
                              <button
                                className="rounded border border-slate-200 px-2 py-0.5 text-xs hover:bg-slate-50"
                                onClick={() => adjustStock(product, -1)}
                                type="button"
                              >
                                -1
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3">
                        <button
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            product.publicOrderEnabled
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                          disabled={!isAdmin}
                          onClick={() => isAdmin && togglePublicOrder(product)}
                          type="button"
                        >
                          {product.publicOrderEnabled ? 'Visible' : 'Hidden'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
