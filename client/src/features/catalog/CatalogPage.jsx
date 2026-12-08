import { Coffee, Edit3, Package, Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency } from '../../lib/format'

const CATEGORY_TYPES = [
  ['FOOD', 'Food'],
  ['BEVERAGE', 'Beverages'],
  ['SNACK', 'Snacks'],
  ['CIGARETTE', 'Cigarettes'],
  ['OTHER', 'Other'],
]

const EMPTY_PRODUCT = {
  categoryId: '',
  name: '',
  description: '',
  sku: '',
  imageUrl: '',
  price: '',
  costPrice: '',
  stockTracked: true,
  stockQuantity: '20',
  lowStockThreshold: '5',
  publicOrderEnabled: true,
  counterOrderEnabled: true,
  isActive: true,
}

export default function CatalogPage() {
  const [categories, setCategories] = useState([])
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [newCategory, setNewCategory] = useState({ name: '', type: 'FOOD', displayOrder: 0, publicOrderEnabled: true })
  const [editingCategory, setEditingCategory] = useState(null)

  const [productForm, setProductForm] = useState(EMPTY_PRODUCT)
  const [editingProductId, setEditingProductId] = useState(null)

  const loadData = useCallback(async () => {
    try {
      const [catRes, prodRes] = await Promise.all([
        api.get('/catalog/categories'),
        api.get('/catalog/products'),
      ])
      setCategories(catRes.data.categories)
      setProducts(prodRes.data.products)
      if (catRes.data.categories.length) {
        setProductForm((prev) => (
          prev.categoryId ? prev : { ...prev, categoryId: catRes.data.categories[0].id }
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

  async function handleSaveCategory(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    try {
      if (editingCategory) {
        await api.patch(`/catalog/categories/${editingCategory.id}`, {
          name: editingCategory.name,
          type: editingCategory.type,
          displayOrder: Number(editingCategory.displayOrder || 0),
          publicOrderEnabled: editingCategory.publicOrderEnabled,
          isActive: editingCategory.isActive,
        })
        setEditingCategory(null)
        setNotice('Category updated.')
      } else {
        await api.post('/catalog/categories', {
          ...newCategory,
          displayOrder: Number(newCategory.displayOrder || 0),
        })
        setNewCategory({ name: '', type: 'FOOD', displayOrder: 0, publicOrderEnabled: true })
        setNotice('Category created.')
      }
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleDeleteCategory(category) {
    if (!window.confirm(`Delete category "${category.name}"?`)) return
    setError('')
    try {
      await api.delete(`/catalog/categories/${category.id}`)
      setNotice('Category deleted.')
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleSaveProduct(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    try {
      const payload = {
        categoryId: productForm.categoryId,
        name: productForm.name.trim(),
        description: productForm.description.trim() || null,
        sku: productForm.sku.trim() || null,
        imageUrl: productForm.imageUrl.trim() || null,
        price: Number(productForm.price),
        costPrice: productForm.costPrice === '' ? null : Number(productForm.costPrice),
        stockTracked: productForm.stockTracked,
        stockQuantity: Number(productForm.stockQuantity),
        lowStockThreshold: Number(productForm.lowStockThreshold),
        publicOrderEnabled: productForm.publicOrderEnabled,
        counterOrderEnabled: productForm.counterOrderEnabled,
        isActive: productForm.isActive,
      }

      if (editingProductId) {
        await api.patch(`/catalog/products/${editingProductId}`, payload)
        setEditingProductId(null)
        setNotice('Product updated.')
      } else {
        await api.post('/catalog/products', payload)
        setNotice('Product added to menu.')
      }
      setProductForm({ ...EMPTY_PRODUCT, categoryId: categories[0]?.id || '' })
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  function startEditProduct(product) {
    setEditingProductId(product.id)
    setProductForm({
      categoryId: product.categoryId,
      name: product.name,
      description: product.description || '',
      sku: product.sku || '',
      imageUrl: product.imageUrl || '',
      price: String(product.price),
      costPrice: product.costPrice !== null && product.costPrice !== undefined ? String(product.costPrice) : '',
      stockTracked: product.stockTracked,
      stockQuantity: String(product.stockQuantity),
      lowStockThreshold: String(product.lowStockThreshold),
      publicOrderEnabled: product.publicOrderEnabled,
      counterOrderEnabled: product.counterOrderEnabled,
      isActive: product.isActive,
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleDeleteOrArchiveProduct(product) {
    if (!window.confirm(`Remove or archive "${product.name}"?`)) return
    setError('')
    try {
      const { data } = await api.delete(`/catalog/products/${product.id}`)
      setNotice(data.archived ? `${product.name} archived (linked to historical sales).` : `${product.name} deleted.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-white">Menu &amp; Product Management</h1>
        <p className="mt-1 text-sm text-slate-400">
          Manage dynamic categories, selling/cost prices, product images, and Counter vs. QR menu visibility
        </p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">{notice}</p>}

      <div className="grid gap-6 xl:grid-cols-[1fr_1.5fr]">
        {/* Category Management */}
        <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
          <h2 className="mb-4 text-base font-semibold text-white">
            {editingCategory ? `Edit Category · ${editingCategory.name}` : 'Categories'}
          </h2>
          <form className="space-y-3" onSubmit={handleSaveCategory}>
            <div className="grid grid-cols-2 gap-2">
              <input
                className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                onChange={(e) =>
                  editingCategory
                    ? setEditingCategory((c) => ({ ...c, name: e.target.value }))
                    : setNewCategory((c) => ({ ...c, name: e.target.value }))
                }
                placeholder="Category name"
                required
                value={editingCategory ? editingCategory.name : newCategory.name}
              />
              <select
                className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                onChange={(e) =>
                  editingCategory
                    ? setEditingCategory((c) => ({ ...c, type: e.target.value }))
                    : setNewCategory((c) => ({ ...c, type: e.target.value }))
                }
                value={editingCategory ? editingCategory.type : newCategory.type}
              >
                {CATEGORY_TYPES.map(([val, label]) => (
                  <option key={val} value={val}>{label}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <span>Order:</span>
                <input
                  className="w-16 rounded-lg border border-slate-700 bg-[#0b0f15] px-2 py-1 text-sm text-white"
                  min="0"
                  onChange={(e) =>
                    editingCategory
                      ? setEditingCategory((c) => ({ ...c, displayOrder: e.target.value }))
                      : setNewCategory((c) => ({ ...c, displayOrder: e.target.value }))
                  }
                  type="number"
                  value={editingCategory ? editingCategory.displayOrder : newCategory.displayOrder}
                />
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  checked={editingCategory ? editingCategory.publicOrderEnabled : newCategory.publicOrderEnabled}
                  onChange={(e) =>
                    editingCategory
                      ? setEditingCategory((c) => ({ ...c, publicOrderEnabled: e.target.checked }))
                      : setNewCategory((c) => ({ ...c, publicOrderEnabled: e.target.checked }))
                  }
                  type="checkbox"
                />
                Public QR Visible
              </label>
              <div className="flex gap-2">
                {editingCategory && (
                  <button
                    className="rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300"
                    onClick={() => setEditingCategory(null)}
                    type="button"
                  >
                    Cancel
                  </button>
                )}
                <button className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950" type="submit">
                  {editingCategory ? 'Update' : 'Add Category'}
                </button>
              </div>
            </div>
          </form>

          <div className="mt-5 space-y-2">
            {categories.map((cat) => (
              <div key={cat.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0b0f15] px-3.5 py-2.5 text-sm">
                <div>
                  <span className="font-semibold text-white">{cat.name}</span>
                  <span className="ml-2 text-xs text-slate-400">
                    {cat.type} · #{cat.displayOrder} · {cat.publicOrderEnabled ? 'QR On' : 'QR Hidden'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    aria-label={`Edit ${cat.name}`}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                    onClick={() => setEditingCategory(cat)}
                    type="button"
                  >
                    <Edit3 size={15} />
                  </button>
                  <button
                    aria-label={`Delete ${cat.name}`}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-rose-400"
                    onClick={() => handleDeleteCategory(cat)}
                    type="button"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Add / Edit Product */}
        <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
          <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-white">
            <Plus size={18} className="text-emerald-400" />
            {editingProductId ? 'Edit Product' : 'Add Product'}
          </h2>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={handleSaveProduct}>
            <label className="block">
              <span className="mb-1 block text-xs text-slate-400">Category</span>
              <select
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                onChange={(e) => setProductForm((p) => ({ ...p, categoryId: e.target.value }))}
                required
                value={productForm.categoryId}
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-slate-400">Product Name</span>
              <input
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                onChange={(e) => setProductForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Cold Coffee"
                required
                value={productForm.name}
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs text-slate-400">Selling Price (₹)</span>
              <input
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                min="0.01"
                onChange={(e) => setProductForm((p) => ({ ...p, price: e.target.value }))}
                required
                step="0.01"
                type="number"
                value={productForm.price}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-slate-400">Cost Price (₹ optional)</span>
              <input
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                min="0"
                onChange={(e) => setProductForm((p) => ({ ...p, costPrice: e.target.value }))}
                step="0.01"
                type="number"
                value={productForm.costPrice}
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs text-slate-400">Stock Quantity</span>
              <input
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                min="0"
                onChange={(e) => setProductForm((p) => ({ ...p, stockQuantity: e.target.value }))}
                type="number"
                value={productForm.stockQuantity}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-slate-400">Low Stock Alert Threshold</span>
              <input
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                min="0"
                onChange={(e) => setProductForm((p) => ({ ...p, lowStockThreshold: e.target.value }))}
                type="number"
                value={productForm.lowStockThreshold}
              />
            </label>

            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs text-slate-400">Optional Image URL</span>
              <div className="flex gap-2">
                <input
                  className="flex-1 rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                  onChange={(e) => setProductForm((p) => ({ ...p, imageUrl: e.target.value }))}
                  placeholder="https://example.com/item.jpg"
                  type="url"
                  value={productForm.imageUrl}
                />
                {productForm.imageUrl && (
                  <button
                    className="rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300"
                    onClick={() => setProductForm((p) => ({ ...p, imageUrl: '' }))}
                    type="button"
                  >
                    Remove
                  </button>
                )}
              </div>
              {productForm.imageUrl && (
                <img alt="Preview" className="mt-2 h-20 w-28 rounded-lg border border-slate-700 object-cover" src={productForm.imageUrl} />
              )}
            </label>

            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs text-slate-400">Description (optional)</span>
              <input
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                onChange={(e) => setProductForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Short menu description"
                value={productForm.description}
              />
            </label>

            <div className="flex flex-wrap items-center gap-4 pt-1 sm:col-span-2">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-300">
                <input
                  checked={productForm.publicOrderEnabled}
                  onChange={(e) => setProductForm((p) => ({ ...p, publicOrderEnabled: e.target.checked }))}
                  type="checkbox"
                />
                Show on QR Menu
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-300">
                <input
                  checked={productForm.counterOrderEnabled}
                  onChange={(e) => setProductForm((p) => ({ ...p, counterOrderEnabled: e.target.checked }))}
                  type="checkbox"
                />
                Show on Counter POS
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-300">
                <input
                  checked={productForm.stockTracked}
                  onChange={(e) => setProductForm((p) => ({ ...p, stockTracked: e.target.checked }))}
                  type="checkbox"
                />
                Track Stock
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-300">
                <input
                  checked={productForm.isActive}
                  onChange={(e) => setProductForm((p) => ({ ...p, isActive: e.target.checked }))}
                  type="checkbox"
                />
                Active
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
              {editingProductId && (
                <button
                  className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm text-slate-300"
                  onClick={() => {
                    setEditingProductId(null)
                    setProductForm({ ...EMPTY_PRODUCT, categoryId: categories[0]?.id || '' })
                  }}
                  type="button"
                >
                  Cancel Edit
                </button>
              )}
              <button className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400" type="submit">
                {editingProductId ? 'Save Changes' : 'Create Product'}
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Product Table */}
      <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
        <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-white">
          <Package size={18} className="text-emerald-400" />
          All Products ({products.length})
        </h2>
        {loading ? (
          <p className="text-sm text-slate-400">Loading catalog…</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <tr>
                  <th className="py-3 pr-4">Item</th>
                  <th className="py-3 pr-4">Category</th>
                  <th className="py-3 pr-4 text-right">Price</th>
                  <th className="py-3 pr-4 text-right">Stock</th>
                  <th className="py-3 pr-4">QR</th>
                  <th className="py-3 pr-4">Counter</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {products.map((product) => (
                  <tr key={product.id}>
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-3">
                        {product.imageUrl ? (
                          <img alt={product.name} className="size-10 rounded-lg object-cover" src={product.imageUrl} />
                        ) : (
                          <div className="grid size-10 place-items-center rounded-lg bg-slate-800 text-slate-500">
                            <Coffee size={16} />
                          </div>
                        )}
                        <div>
                          <p className="font-semibold text-white">{product.name}</p>
                          {product.sku && <p className="text-xs text-slate-400">{product.sku}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-slate-300">{product.category?.name}</td>
                    <td className="py-3 pr-4 text-right font-semibold text-white">{formatCurrency(product.price)}</td>
                    <td className="py-3 pr-4 text-right text-slate-300">{product.stockTracked ? product.stockQuantity : 'Untracked'}</td>
                    <td className="py-3 pr-4">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${product.publicOrderEnabled ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}>
                        {product.publicOrderEnabled ? 'Visible' : 'Hidden'}
                      </span>
                    </td>
                    <td className="py-3 pr-4">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${product.counterOrderEnabled ? 'bg-blue-500/15 text-blue-300' : 'bg-slate-800 text-slate-400'}`}>
                        {product.counterOrderEnabled ? 'POS On' : 'POS Off'}
                      </span>
                    </td>
                    <td className="py-3 pr-4">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${product.isActive ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'}`}>
                        {product.isActive ? 'Active' : 'Archived'}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                          onClick={() => startEditProduct(product)}
                          type="button"
                        >
                          Edit
                        </button>
                        <button
                          className="rounded-lg border border-rose-500/30 px-2.5 py-1 text-xs font-semibold text-rose-300 hover:bg-rose-500/10"
                          onClick={() => handleDeleteOrArchiveProduct(product)}
                          type="button"
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
