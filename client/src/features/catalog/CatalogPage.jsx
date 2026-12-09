import { Edit3, Leaf, Package, Plus, Search, Star, Trash2 } from 'lucide-react'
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
  isVeg: false,
  isSpecial: false,
  imageUrl: '',
  price: '',
  publicOrderEnabled: true,
  counterOrderEnabled: true,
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
  const [productSearch, setProductSearch] = useState('')
  const [productCategoryFilter, setProductCategoryFilter] = useState('ALL')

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

  const filteredProducts = products.filter((product) => {
    const query = productSearch.trim().toLowerCase()
    const matchesCategory = productCategoryFilter === 'ALL' || product.categoryId === productCategoryFilter
    const matchesSearch = !query || [product.name, product.description, product.sku, product.category?.name]
      .some((value) => value?.toLowerCase().includes(query))
    return matchesCategory && matchesSearch
  })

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
        isVeg: productForm.isVeg,
        isSpecial: productForm.isSpecial,
        imageUrl: productForm.imageUrl.trim() || null,
        price: Number(productForm.price),
        publicOrderEnabled: productForm.publicOrderEnabled,
        counterOrderEnabled: productForm.counterOrderEnabled,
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
      isVeg: product.isVeg ?? false,
      isSpecial: product.isSpecial ?? false,
      imageUrl: product.imageUrl || '',
      price: String(product.price),
      publicOrderEnabled: product.publicOrderEnabled,
      counterOrderEnabled: product.counterOrderEnabled,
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
          Manage menu categories, item details, pricing, images and ordering visibility
        </p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">{notice}</p>}

      <div className="grid gap-4 xl:grid-cols-[1fr_2fr]">
        {/* Category Management */}
        <section className="rounded-2xl border border-slate-800 bg-[#131820] p-4">
          <div className="mb-3 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">
                {editingCategory ? `Edit Category · ${editingCategory.name}` : 'Categories'}
              </h2>
              <p className="text-xs text-slate-500">Manage item groups</p>
            </div>
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{categories.length}</span>
          </div>
          <form className="space-y-2" onSubmit={handleSaveCategory}>
            <div className="grid grid-cols-2 gap-2">
              <input
                className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-2 text-sm text-white"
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
                className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-2 text-sm text-white"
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

          <div className="mt-3 max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {categories.map((cat) => (
              <div key={cat.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0b0f15] px-3 py-2 text-sm">
                <span className="min-w-0 truncate font-medium text-slate-800">{cat.name}</span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="min-w-7 rounded-full bg-slate-100 px-2 py-0.5 text-center text-[11px] font-medium text-slate-600">
                    {cat._count?.products ?? 0}
                  </span>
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
        <section className="rounded-2xl border border-slate-800 bg-[#131820] p-4">
          <h2 className="mb-1 flex items-center gap-2 text-base font-semibold text-white">
            <Plus size={18} className="text-emerald-400" />
            {editingProductId ? 'Edit Menu Item' : 'Add Menu Item'}
          </h2>
          <p className="mb-3 text-xs text-slate-500">Create a new dish or beverage entry for the menu.</p>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={handleSaveProduct}>
            <label className="block">
              <span className="mb-1 block text-xs text-slate-400">Item Name</span>
              <input
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-2 text-sm text-white"
                onChange={(e) => setProductForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Cold Coffee"
                required
                value={productForm.name}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-slate-400">Price (₹)</span>
              <input
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-2 text-sm text-white"
                min="0.01"
                onChange={(e) => setProductForm((p) => ({ ...p, price: e.target.value }))}
                required
                step="0.01"
                type="number"
                value={productForm.price}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-slate-400">Category</span>
              <select
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-2 text-sm text-white"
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
              <span className="mb-1 block text-xs text-slate-400">Image URL (optional)</span>
              <input
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-2 text-sm text-white"
                maxLength="500"
                onChange={(e) => setProductForm((p) => ({ ...p, imageUrl: e.target.value }))}
                placeholder="https://..."
                type="url"
                value={productForm.imageUrl}
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs text-slate-400">Description</span>
              <textarea
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-2 text-sm text-white"
                maxLength="300"
                onChange={(e) => setProductForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Short description of ingredients or preparation"
                rows="2"
                value={productForm.description}
              />
            </label>

            <div className="grid gap-x-4 gap-y-2 border-y border-slate-200 py-2 sm:grid-cols-2 sm:col-span-2">
              <label className="app-toggle">
                <input
                  checked={productForm.publicOrderEnabled}
                  onChange={(e) => setProductForm((p) => ({ ...p, publicOrderEnabled: e.target.checked }))}
                  type="checkbox"
                />
                <span aria-hidden="true" className="app-toggle-track" />
                <span>Show on QR Menu</span>
              </label>
              <label className="app-toggle">
                <input
                  checked={productForm.counterOrderEnabled}
                  onChange={(e) => setProductForm((p) => ({ ...p, counterOrderEnabled: e.target.checked }))}
                  type="checkbox"
                />
                <span aria-hidden="true" className="app-toggle-track" />
                <span>Show on Counter POS</span>
              </label>
              <label className="app-toggle">
                <input
                  checked={productForm.isVeg}
                  onChange={(e) => setProductForm((p) => ({ ...p, isVeg: e.target.checked }))}
                  type="checkbox"
                />
                <span aria-hidden="true" className="app-toggle-track" />
                <span>Vegetarian</span>
              </label>
              <label className="app-toggle app-toggle-special">
                <input
                  checked={productForm.isSpecial}
                  onChange={(e) => setProductForm((p) => ({ ...p, isSpecial: e.target.checked }))}
                  type="checkbox"
                />
                <span aria-hidden="true" className="app-toggle-track" />
                <span>Today&apos;s Special</span>
              </label>
            </div>

            <div className="flex gap-2 sm:col-span-2">
              {editingProductId && (
                <button
                  className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300"
                  onClick={() => {
                    setEditingProductId(null)
                    setProductForm({ ...EMPTY_PRODUCT, categoryId: categories[0]?.id || '' })
                  }}
                  type="button"
                >
                  Cancel Edit
                </button>
              )}
              <button className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400" type="submit">
                <Plus size={16} />
                {editingProductId ? 'Save Menu Item' : 'Add Menu Item'}
              </button>
            </div>
          </form>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-800 bg-[#131820] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Package size={18} className="text-emerald-400" />
            All Products <span className="text-sm font-normal text-slate-500">({filteredProducts.length}/{products.length})</span>
          </h2>
          <label className="relative w-full sm:max-w-xs">
            <Search aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              aria-label="Search menu items"
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900"
              onChange={(e) => setProductSearch(e.target.value)}
              placeholder="Search menu items"
              type="search"
              value={productSearch}
            />
          </label>
        </div>

        <div aria-label="Filter products by category" className="mt-3 flex gap-2 overflow-x-auto pb-1">
          <button
            aria-pressed={productCategoryFilter === 'ALL'}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${
              productCategoryFilter === 'ALL'
                ? 'bg-emerald-100 text-emerald-700'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
            onClick={() => setProductCategoryFilter('ALL')}
            type="button"
          >
            All Categories
          </button>
          {categories.map((category) => (
            <button
              aria-pressed={productCategoryFilter === category.id}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${
                productCategoryFilter === category.id
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
              key={category.id}
              onClick={() => setProductCategoryFilter(category.id)}
              type="button"
            >
              {category.name}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm text-slate-400">Loading menu items…</p>
        ) : filteredProducts.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            {products.length ? 'No menu items match these filters.' : 'No products yet. Add your first menu item above.'}
          </p>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredProducts.map((product) => (
              <article key={product.id} className="rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    {product.imageUrl && (
                      <img alt="" className="size-9 shrink-0 rounded-lg object-cover" src={product.imageUrl} />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="truncate text-sm font-semibold text-slate-900">{product.name}</h3>
                        {product.isVeg && <Leaf aria-label="Vegetarian" className="shrink-0 text-emerald-600" size={14} />}
                      </div>
                      <span className="text-[11px] text-slate-500">{product.category?.name || 'Uncategorized'}</span>
                    </div>
                  </div>
                  <span className="shrink-0 text-sm font-bold text-slate-900">{formatCurrency(product.price)}</span>
                </div>
                {product.description && (
                  <p className="mt-2 line-clamp-1 text-xs text-slate-500">{product.description}</p>
                )}
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                      product.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
                    }`}>
                      {product.isActive ? 'AVAILABLE' : 'INACTIVE'}
                    </span>
                    {product.isSpecial && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-1 text-[10px] font-medium text-amber-800">
                        <Star size={11} /> Special
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      aria-label={`Edit ${product.name}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      onClick={() => startEditProduct(product)}
                      title="Edit menu item"
                      type="button"
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      aria-label={`Remove ${product.name}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      onClick={() => handleDeleteOrArchiveProduct(product)}
                      title="Remove menu item"
                      type="button"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
