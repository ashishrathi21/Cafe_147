import {
  CheckCircle2,
  ChevronRight,
  Leaf,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Star,
  Utensils,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, getErrorMessage } from "../auth/api";
import { formatCurrency } from "../../lib/format";
import DietMark from "../../components/DietMark";

function ProductImage({ src, alt }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  return (
    <img
      alt={alt}
      className="mb-3 h-40 w-full rounded-xl object-cover"
      loading="lazy"
      onError={() => setFailed(true)}
      src={src}
    />
  );
}

function statusLabel(status) {
  if (!status) return "PENDING";
  return status.replace(/_/g, " ");
}

export default function QrOrderPage() {
  const [searchParams] = useSearchParams();
  const tableCode = searchParams.get("table") || "";
  const [businessName, setBusinessName] = useState("Cafe 147");
  const [table, setTable] = useState(null);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState({});
  const [customerNote, setCustomerNote] = useState("");
  const [search, setSearch] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState("ALL");
  const [cartOpen, setCartOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [confirmedOrder, setConfirmedOrder] = useState(null);

  useEffect(() => {
    const query = tableCode ? `?table=${encodeURIComponent(tableCode)}` : "";
    api
      .get(`/public/menu${query}`)
      .then(({ data }) => {
        setBusinessName(data.businessName || "Cafe 147");
        setTable(data.table || null);
        setCategories(data.categories || []);
        setProducts(data.products || []);
        setError("");
      })
      .catch((requestError) => setError(getErrorMessage(requestError)))
      .finally(() => setLoading(false));
  }, [tableCode]);

  function changeQuantity(product, delta) {
    setCart((previous) => {
      const quantity = Math.max(0, (previous[product.id] || 0) + delta);
      const next = { ...previous };
      if (quantity) next[product.id] = quantity;
      else delete next[product.id];
      return next;
    });
  }

  const cartItems = Object.entries(cart)
    .map(([id, quantity]) => ({
      product: products.find((item) => item.id === id),
      quantity,
    }))
    .filter((item) => item.product);
  const itemCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const total = cartItems.reduce(
    (sum, item) => sum + Number(item.product.price) * item.quantity,
    0,
  );

  const searchTerm = search.trim().toLowerCase();
  const visibleProducts = products.filter((product) => {
    if (
      selectedCategoryId !== "ALL" &&
      product.categoryId !== selectedCategoryId
    )
      return false;
    if (vegOnly && !product.isVeg) return false;
    if (searchTerm && !product.name.toLowerCase().includes(searchTerm))
      return false;
    return true;
  });

  async function handleSubmit(event) {
    event.preventDefault();
    if (!cartItems.length) return;
    setSubmitting(true);
    setError("");
    try {
      const { data } = await api.post("/public/orders", {
        tableCode: table?.code || tableCode || null,
        customerNote: customerNote.trim() || null,
        items: cartItems.map(({ product, quantity }) => ({
          productId: product.id,
          quantity,
        })),
      });
      setConfirmedOrder(data.order);
      setCart({});
      setCustomerNote("");
      setCartOpen(false);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  if (confirmedOrder) {
    const confirmedItems = confirmedOrder.items || [];
    const confirmedTotal = confirmedItems.reduce(
      (sum, item) => sum + Number(item.lineTotal),
      0,
    );
    return (
      <main className="app-page-surface min-h-screen">
        <div className="mx-auto flex min-h-screen max-w-2xl flex-col px-5 py-10">
          <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-emerald-500/10">
            <CheckCircle2 className="text-emerald-600" size={34} />
          </div>
          <h1 className="mt-5 text-center text-2xl font-bold">
            Order Confirmed!
          </h1>
          <p className="mt-2 text-center text-sm text-slate-500">
            Your food is being prepared. It will be served to{" "}
            {table ? table.name : "your table"}.
          </p>

          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="font-display text-xs font-bold uppercase tracking-wider text-slate-500">
                Order Status
              </span>
              <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-bold uppercase tracking-wide text-amber-600">
                {statusLabel(confirmedOrder.status)}
              </span>
            </div>

            <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
              {confirmedItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <span className="text-slate-700">
                    {item.quantity}x {item.productName}
                  </span>
                  <span className="shrink-0 font-semibold text-slate-900">
                    {formatCurrency(item.lineTotal)}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
              <div>
                <p className="font-display text-base font-bold">Total Amount</p>
                <p className="text-xs text-slate-500">Pay at Counter</p>
              </div>
              <span className="font-display text-2xl font-bold text-emerald-600">
                {formatCurrency(confirmedTotal)}
              </span>
            </div>
          </section>

          <button
            className="mx-auto mt-6 font-display text-sm font-bold text-emerald-600"
            onClick={() => setConfirmedOrder(null)}
            type="button"
          >
            + Add more items {table ? `for ${table.name}` : ""}
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="app-page-surface min-h-screen pb-32">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3.5">
          <div className="min-w-0">
            <h1 className="truncate font-display text-lg font-bold">
              {businessName}
            </h1>
            <p className="text-xs text-slate-500">Live Digital Menu</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {table && (
              <span className="hidden rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-600 sm:inline-block">
                {table.name}
              </span>
            )}
            <button
              aria-label={`Cart, ${itemCount} ${itemCount === 1 ? "item" : "items"}`}
              className="relative grid size-11 place-items-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
              onClick={() => itemCount > 0 && setCartOpen(true)}
              type="button"
            >
              <ShoppingBag size={20} />
              {itemCount > 0 && (
                <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-emerald-500 px-1 text-[11px] font-bold text-slate-950">
                  {itemCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-2xl px-4 py-5">
        {error && (
          <p
            role="alert"
            className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300"
          >
            {error}
          </p>
        )}

        <div className="mb-4 flex items-center gap-2.5">
          <label className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              size={17}
            />
            <input
              aria-label="Search menu"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3 text-sm"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search dishes, drinks…"
              type="search"
              value={search}
            />
          </label>
          <button
            aria-pressed={vegOnly}
            className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition ${
              vegOnly
                ? "border-emerald-500 bg-emerald-500/10 text-emerald-600"
                : "border-slate-200 bg-slate-50 text-slate-500"
            }`}
            onClick={() => setVegOnly((value) => !value)}
            type="button"
          >
            <Leaf size={16} />
            Veg Only
          </button>
        </div>

        <nav
          aria-label="Menu categories"
          className="mb-4 flex gap-2 overflow-x-auto pb-1"
        >
          <button
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold transition ${
              selectedCategoryId === "ALL"
                ? "bg-emerald-500 text-slate-950"
                : "border border-slate-200 bg-white text-slate-500"
            }`}
            onClick={() => setSelectedCategoryId("ALL")}
            type="button"
          >
            All Items
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold transition ${
                selectedCategoryId === cat.id
                  ? "bg-emerald-500 text-slate-950"
                  : "border border-slate-200 bg-white text-slate-500"
              }`}
              onClick={() => setSelectedCategoryId(cat.id)}
              type="button"
            >
              {cat.name}
            </button>
          ))}
        </nav>

        {loading && <p className="text-sm text-slate-500">Loading menu…</p>}

        {!loading && visibleProducts.length === 0 && (
          <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            No menu items match your selection. Please ask at the counter.
          </p>
        )}

        {!loading && visibleProducts.length > 0 && (
          <div className="space-y-3">
            {visibleProducts.map((product) => {
              const quantity = cart[product.id] || 0;
              return (
                <article
                  key={product.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <ProductImage alt={product.name} src={product.imageUrl} />
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <DietMark isVeg={product.isVeg} size={16} />
                      <h3 className="truncate font-display text-base font-bold">
                        {product.name}
                      </h3>
                    </div>
                    {quantity > 0 ? (
                      <div className="flex shrink-0 items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-1">
                        <button
                          aria-label={`Remove one ${product.name}`}
                          className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700"
                          onClick={() => changeQuantity(product, -1)}
                          type="button"
                        >
                          <Minus size={15} />
                        </button>
                        <span className="w-6 text-center text-sm font-bold">
                          {quantity}
                        </span>
                        <button
                          aria-label={`Add one ${product.name}`}
                          className="grid size-8 place-items-center rounded-lg bg-emerald-500 text-slate-950"
                          onClick={() => changeQuantity(product, 1)}
                          type="button"
                        >
                          <Plus size={15} />
                        </button>
                      </div>
                    ) : (
                      <button
                        className="shrink-0 rounded-xl bg-emerald-500 px-5 py-2 text-sm font-bold text-slate-950"
                        onClick={() => changeQuantity(product, 1)}
                        type="button"
                      >
                        Add
                      </button>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-display text-lg font-bold">
                      {formatCurrency(product.price)}
                    </span>
                    <span className="text-xs text-slate-500">
                      · {product.category?.name}
                    </span>
                    {product.isSpecial && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                        <Star size={11} /> Today&apos;s Special
                      </span>
                    )}
                  </div>
                  {product.description && (
                    <p className="mt-2 text-sm text-slate-500">
                      {product.description}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {itemCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3.5">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {itemCount} {itemCount === 1 ? "item" : "items"} selected
              </p>
              <p className="font-display text-lg font-bold">
                {formatCurrency(total)}
              </p>
            </div>
            <button
              className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950"
              onClick={() => setCartOpen(true)}
              type="button"
            >
              Review Order
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      )}

      {cartOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
          onClick={() => setCartOpen(false)}
        >
          <form
            className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 sm:rounded-2xl"
            onClick={(event) => event.stopPropagation()}
            onSubmit={handleSubmit}
          >
            <div className="mx-auto h-1.5 w-12 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-display text-xl font-bold">
                  Confirm Your Order
                </h2>
                <p className="mt-0.5 text-sm text-slate-500">
                  Order will be sent directly to your table
                </p>
              </div>
              <button
                aria-label="Close"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                onClick={() => setCartOpen(false)}
                type="button"
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <span className="text-sm font-semibold text-slate-700">
                Total Amount {table ? `(${table.name})` : ""}
              </span>
              <span className="font-display text-lg font-bold text-emerald-600">
                {formatCurrency(total)}
              </span>
            </div>

            <div className="max-h-52 space-y-3 overflow-y-auto rounded-xl border border-slate-200 p-3.5">
              {cartItems.map(({ product, quantity }) => (
                <div
                  key={product.id}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <span className="text-slate-700">
                    {product.name} × {quantity}
                  </span>
                  <span className="shrink-0 font-semibold">
                    {formatCurrency(Number(product.price) * quantity)}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3">
              <Utensils className="shrink-0 text-emerald-600" size={18} />
              <div className="flex-1">
                <p className="text-sm font-semibold text-slate-700">
                  Pay at Counter
                </p>
                <p className="text-xs text-slate-500">
                  Pay when food arrives at your table
                </p>
              </div>
              <CheckCircle2 className="shrink-0 text-emerald-600" size={20} />
            </div>

            <textarea
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
              maxLength="300"
              onChange={(event) => setCustomerNote(event.target.value)}
              placeholder="Optional cooking / serving instructions…"
              rows="2"
              value={customerNote}
            />

            <div className="flex gap-3">
              <button
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-500"
                onClick={() => setCartOpen(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="flex-[1.6] rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-slate-950 disabled:opacity-50"
                disabled={submitting}
                type="submit"
              >
                {submitting ? "Placing Order…" : "Confirm & Place Order"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
