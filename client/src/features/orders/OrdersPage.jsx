import {
  Banknote,
  Cigarette as CigaretteIcon,
  CreditCard,
  Minus,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, getErrorMessage } from "../auth/api";
import { useAuth } from "../auth/AuthContext";
import { isAdminRole } from "../../lib/permissions";
import { formatCurrency, newIdempotencyKey } from "../../lib/format";
import { ToastBridge } from "../../lib/toast";
import { useRealtime } from "../../realtime/SocketProvider";
import DietMark from "../../components/DietMark";

// Synthetic category pill for the counter-only cigarette stock, which lives
// outside the regular menu categories.
const CIGARETTE_TAB = "__CIGARETTES__";

const EMPTY_CIGARETTE = {
  name: "",
  packSize: "",
  price: "",
  loosePrice: "",
  costPrice: "",
};

function cartKey(productId, variant) {
  return variant ? `${productId}::${variant}` : productId;
}

function parseCartKey(key) {
  const separator = key.indexOf("::");
  if (separator === -1) return { productId: key, variant: undefined };
  return {
    productId: key.slice(0, separator),
    variant: key.slice(separator + 2),
  };
}

function unitPriceFor(product, variant) {
  if (variant === "LOOSE") return Number(product.loosePrice || 0);
  return Number(product.price);
}

// Counter-only cigarette tile. Shows both pack and loose prices and, when
// `onAdd` is supplied, lets the cashier add either variant to the current sale.
function CigaretteTile({
  product,
  quantityFor,
  onAdd,
  onRemove,
  locked,
  canManage,
  onEdit,
  onDelete,
}) {
  const hasLoose =
    product.loosePrice !== null && product.loosePrice !== undefined;
  const sellable = Boolean(onAdd);

  const variants = [
    { key: "PACK", label: "Pack", price: product.price },
    ...(hasLoose
      ? [{ key: "LOOSE", label: "Loose", price: product.loosePrice }]
      : []),
  ];

  return (
    <article className="flex h-full flex-col rounded-xl border border-slate-800 bg-[#0b0f15] p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <CigaretteIcon className="shrink-0 text-rose-400" size={15} />
            <h3 className="truncate text-sm font-bold text-white">
              {product.name}
            </h3>
          </div>
          <p className="mt-0.5 text-[10px] uppercase tracking-wide text-slate-500">
            {product.packSize
              ? `Pack of ${product.packSize} sticks`
              : "Cigarette pack"}
          </p>
        </div>
        {canManage && (
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              aria-label={`Edit ${product.name}`}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              onClick={() => onEdit(product)}
              type="button"
            >
              <Pencil size={14} />
            </button>
            <button
              aria-label={`Delete ${product.name}`}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-400"
              onClick={() => onDelete(product)}
              type="button"
            >
              <Trash2 size={14} />
            </button>
          </div>
        )}
      </div>

      <div className="mt-3 space-y-1.5">
        {variants.map((variant) => {
          const quantity = quantityFor
            ? quantityFor(product, variant.key)
            : 0;
          return (
            <div
              key={variant.key}
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#111827] px-2 py-1.5"
            >
              <div className="flex min-w-0 items-baseline gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {variant.label}
                </span>
                <span className="text-sm font-bold text-amber-400">
                  {formatCurrency(variant.price)}
                </span>
              </div>
              {sellable &&
                (quantity > 0 ? (
                  <div className="flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-1">
                    <button
                      aria-label={`Remove one ${product.name} ${variant.label}`}
                      className="grid size-5 place-items-center rounded text-amber-200 hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                      disabled={locked}
                      onClick={() => onRemove(product, variant.key)}
                      type="button"
                    >
                      <Minus size={12} />
                    </button>
                    <span className="min-w-4 text-center text-xs font-bold text-black">
                      {quantity}
                    </span>
                    <button
                      aria-label={`Add one ${product.name} ${variant.label}`}
                      className="grid size-5 place-items-center rounded bg-amber-400 text-slate-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
                      disabled={locked}
                      onClick={() => onAdd(product, variant.key)}
                      type="button"
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                ) : (
                  <button
                    className="rounded-md border border-slate-700 px-2.5 py-1 text-[10px] font-semibold text-slate-200 transition hover:border-amber-500 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
                    disabled={locked}
                    onClick={() => onAdd(product, variant.key)}
                    type="button"
                  >
                    Add
                  </button>
                ))}
            </div>
          );
        })}
      </div>
    </article>
  );
}

export default function OrdersPage() {
  const { user } = useAuth();
  const { revision } = useRealtime();
  const canManage = isAdminRole(user?.role);
  const [searchParams] = useSearchParams();
  const requestedBillId = searchParams.get("bill") || "";
  const [products, setProducts] = useState([]);
  const [cigarettes, setCigarettes] = useState([]);
  const [categories, setCategories] = useState([]);
  const [bills, setBills] = useState([]);
  const [cart, setCart] = useState({});
  const [selectedBillId, setSelectedBillId] = useState(requestedBillId);
  const [selectedCategoryId, setSelectedCategoryId] = useState("ALL");
  const [paymentMode, setPaymentMode] = useState("UPI");
  const [customerNote, setCustomerNote] = useState("");
  const [search, setSearch] = useState("");
  const [saleOpen, setSaleOpen] = useState(false);
  const [pendingSaleBill, setPendingSaleBill] = useState(null);
  const [pendingPaymentKey, setPendingPaymentKey] = useState("");
  const [cigModalOpen, setCigModalOpen] = useState(false);
  const [cigEditingId, setCigEditingId] = useState(null);
  const [cigForm, setCigForm] = useState(EMPTY_CIGARETTE);
  const [cigSaving, setCigSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadData() {
    try {
      const [prodRes, catRes, billRes, cigRes] = await Promise.all([
        api.get("/catalog/products?counter=true"),
        api.get("/catalog/categories"),
        api.get("/bills"),
        api.get("/catalog/cigarettes"),
      ]);
      setProducts(prodRes.data.products);
      setCategories(catRes.data.categories.filter((c) => c.isActive));
      setBills(billRes.data.bills.filter((b) => b.status !== "VOID"));
      setCigarettes(cigRes.data.products);
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get("/catalog/products?counter=true"),
      api.get("/catalog/categories"),
      api.get("/bills"),
      api.get("/catalog/cigarettes"),
    ])
      .then(([prodRes, catRes, billRes, cigRes]) => {
        if (!active) return;
        setProducts(prodRes.data.products);
        setCategories(catRes.data.categories.filter((c) => c.isActive));
        setBills(billRes.data.bills.filter((b) => b.status !== "VOID"));
        setCigarettes(cigRes.data.products);
        setError("");
      })
      .catch((requestError) => {
        if (active) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [revision]);

  function changeQty(product, delta, variant) {
    const key = cartKey(product.id, variant);
    setCart((prev) => {
      const current = prev[key] || 0;
      const next = Math.max(0, current + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      }
      return { ...prev, [key]: next };
    });
  }

  const allProducts = [...products, ...cigarettes];

  const cartEntries = Object.entries(cart)
    .map(([key, quantity]) => {
      const { productId, variant } = parseCartKey(key);
      const product = allProducts.find((p) => p.id === productId);
      return product ? { key, product, quantity, variant } : null;
    })
    .filter(Boolean);

  const cartItemsPayload = cartEntries.map((entry) => ({
    productId: entry.product.id,
    quantity: entry.quantity,
    ...(entry.variant ? { variant: entry.variant } : {}),
  }));

  const cartTotal = cartEntries.reduce(
    (sum, entry) =>
      sum + unitPriceFor(entry.product, entry.variant) * entry.quantity,
    0,
  );

  const onCigaretteTab = selectedCategoryId === CIGARETTE_TAB;
  const searchTerm = search.trim().toLowerCase();

  const visibleProducts = onCigaretteTab
    ? []
    : products.filter(
        (p) =>
          (selectedCategoryId === "ALL" ||
            p.categoryId === selectedCategoryId) &&
          `${p.name} ${p.category?.name || ""}`
            .toLowerCase()
            .includes(searchTerm),
      );

  const visibleCigarettes = onCigaretteTab
    ? cigarettes.filter((p) => p.name.toLowerCase().includes(searchTerm))
    : [];

  const openTabs = bills.filter((b) => !b.closedAt);

  const amountInCart = (product, variant) =>
    cart[cartKey(product.id, variant)] || 0;

  async function handleCounterCheckout(event) {
    event.preventDefault();
    if (!cartEntries.length) return;
    setSubmitting(true);
    setError("");
    setNotice("");
    let bill = pendingSaleBill;
    let paymentKey = pendingPaymentKey;
    try {
      if (selectedBillId) {
        const { data } = await api.post(`/bills/${selectedBillId}/items/bulk`, {
          items: cartItemsPayload,
        });
        setCart({});
        setSaleOpen(false);
        setNotice(`Added items to tab ${data.bill.billNumber}.`);
      } else {
        if (!bill) {
          const { data } = await api.post("/orders", {
            reference: "Direct Counter Sale",
            customerNote: customerNote.trim() || null,
            items: cartItemsPayload,
          });
          bill = data.bill;
          setPendingSaleBill(bill);
          paymentKey = newIdempotencyKey();
          setPendingPaymentKey(paymentKey);
        }
        const amountDue = Math.max(
          0,
          Number(bill.total) - Number(bill.amountPaid),
        );
        if (amountDue > 0) {
          await api.post(`/bills/${bill.id}/payments`, {
            amount: amountDue,
            method: paymentMode,
            billPayerId: bill.payers[0]?.id || null,
            idempotencyKey: paymentKey || newIdempotencyKey(),
          });
        }
        setCart({});
        setSaleOpen(false);
        setPendingSaleBill(null);
        setPendingPaymentKey("");
        setCustomerNote("");
        setNotice(
          `Direct Counter Sale completed (${bill.billNumber}) · Paid via ${paymentMode}.`,
        );
      }
      await loadData();
    } catch (requestError) {
      if (bill) setPendingSaleBill(bill);
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  function openCigaretteForm(product = null) {
    setError("");
    setNotice("");
    if (product) {
      setCigEditingId(product.id);
      setCigForm({
        name: product.name,
        packSize: product.packSize != null ? String(product.packSize) : "",
        price: product.price != null ? String(product.price) : "",
        loosePrice:
          product.loosePrice != null ? String(product.loosePrice) : "",
        costPrice:
          product.costPrice != null ? String(product.costPrice) : "",
      });
    } else {
      setCigEditingId(null);
      setCigForm(EMPTY_CIGARETTE);
    }
    setCigModalOpen(true);
  }

  function closeCigaretteForm() {
    setCigModalOpen(false);
    setCigEditingId(null);
    setCigForm(EMPTY_CIGARETTE);
  }

  async function handleSaveCigarette(event) {
    event.preventDefault();
    setCigSaving(true);
    setError("");
    setNotice("");
    try {
      const payload = {
        name: cigForm.name.trim(),
        price: Number(cigForm.price),
        packSize: cigForm.packSize === "" ? null : Number(cigForm.packSize),
        loosePrice: cigForm.loosePrice === "" ? null : Number(cigForm.loosePrice),
        costPrice: cigForm.costPrice === "" ? null : Number(cigForm.costPrice),
      };
      if (cigEditingId) {
        await api.patch(`/catalog/cigarettes/${cigEditingId}`, payload);
        setNotice("Cigarette updated.");
      } else {
        await api.post("/catalog/cigarettes", payload);
        setNotice("Cigarette added.");
      }
      closeCigaretteForm();
      await loadData();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setCigSaving(false);
    }
  }

  async function handleDeleteCigarette(product) {
    if (!window.confirm(`Delete "${product.name}" from cigarettes?`)) return;
    setError("");
    try {
      const { data } = await api.delete(`/catalog/cigarettes/${product.id}`);
      setNotice(
        data.archived
          ? `${product.name} archived (linked to past sales).`
          : `${product.name} deleted.`,
      );
      await loadData();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  const locked = submitting || Boolean(pendingSaleBill);

  function renderCategoryPills(variant) {
    const pillClass = (active) =>
      variant === "modal"
        ? `whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-semibold ${
            active
              ? "bg-amber-100 text-amber-700"
              : "border border-slate-700 text-slate-300"
          }`
        : `rounded-full px-3.5 py-1.5 text-xs font-semibold ${
            active
              ? "bg-amber-500 text-slate-950"
              : "border border-slate-700 text-slate-300"
          }`;
    return (
      <>
        <button
          className={pillClass(selectedCategoryId === "ALL")}
          onClick={() => setSelectedCategoryId("ALL")}
          type="button"
        >
          All
        </button>
        {variant === "main" &&
          categories.map((cat) => (
            <button
              key={cat.id}
              className={pillClass(selectedCategoryId === cat.id)}
              onClick={() => setSelectedCategoryId(cat.id)}
              type="button"
            >
              {cat.name}
            </button>
          ))}
        <button
          className={`${pillClass(onCigaretteTab)} inline-flex items-center gap-1.5`}
          onClick={() => setSelectedCategoryId(CIGARETTE_TAB)}
          type="button"
        >
          <CigaretteIcon size={13} />
          Cigarettes
        </button>
      </>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Food &amp; Beverage Menu POS
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Energy drinks, snacks, hot food, and counter-only cigarettes
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManage && (
            <button
              className="inline-flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-5 py-2.5 text-sm font-bold text-rose-300 transition hover:bg-rose-500/20"
              onClick={() => openCigaretteForm()}
              type="button"
            >
              <CigaretteIcon size={16} /> Add Cigarette
            </button>
          )}
          <button
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400"
            onClick={() => setSaleOpen(true)}
            type="button"
          >
            <ShoppingBag size={16} /> Direct Counter Sale
          </button>
        </div>
      </header>

      <ToastBridge error={error} notice={notice} />

      <section className="rounded-2xl border border-slate-800 bg-[#131820] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {renderCategoryPills("main")}
          </div>
          <label className="relative block w-full sm:w-64">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
              size={16}
            />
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
        ) : onCigaretteTab ? (
          visibleCigarettes.length ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {visibleCigarettes.map((product) => (
                <CigaretteTile
                  canManage={canManage}
                  key={product.id}
                  onDelete={handleDeleteCigarette}
                  onEdit={openCigaretteForm}
                  product={product}
                />
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-slate-800 bg-[#0b0f15] p-8 text-center text-sm text-slate-400">
              {cigarettes.length
                ? "No cigarettes match this search."
                : canManage
                  ? "No cigarettes yet. Use \u201cAdd Cigarette\u201d to stock one."
                  : "No cigarettes available."}
            </p>
          )
        ) : visibleProducts.length ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {visibleProducts.map((product) => (
              <article
                key={product.id}
                className="flex h-full flex-col rounded-2xl border border-slate-800 bg-[#0b0f15] p-4 transition hover:border-slate-700"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="rounded-md border border-slate-800 px-2 py-1 font-mono text-[10px] text-slate-400">
                    {product.sku || "MENU"}
                  </span>
                  <span className="truncate text-xs font-semibold text-amber-400">
                    {product.category?.name}
                  </span>
                </div>
                <div className="flex items-start gap-1.5">
                  <DietMark
                    isVeg={product.isVeg}
                    size={13}
                    className="mt-0.5"
                  />
                  <h3 className="line-clamp-2 text-sm font-bold leading-snug text-white">
                    {product.name}
                  </h3>
                </div>
                <div className="mt-auto flex items-end justify-between gap-2 border-t border-slate-800 pt-3.5">
                  <span className="text-[10px] uppercase tracking-wide text-slate-500">
                    Price
                  </span>
                  <span className="text-lg font-bold text-white">
                    {formatCurrency(product.price)}
                  </span>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-slate-800 bg-[#0b0f15] p-8 text-center text-sm text-slate-400">
            No menu items match this category or search.
          </p>
        )}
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
                  <h2
                    className="text-sm font-bold text-white"
                    id="counter-sale-title"
                  >
                    DIRECT COUNTER POS SALE
                  </h2>
                  <p className="text-xs text-slate-400">
                    Select items and collect payment
                  </p>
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
                  <Search
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                    size={15}
                  />
                  <input
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] py-2 pl-9 pr-3 text-xs text-white"
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search menu…"
                    value={search}
                  />
                </label>
                <div className="flex max-w-full gap-1.5 overflow-x-auto">
                  {renderCategoryPills("modal")}
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-3">
                {onCigaretteTab ? (
                  visibleCigarettes.length ? (
                    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                      {visibleCigarettes.map((product) => (
                        <CigaretteTile
                          key={product.id}
                          locked={locked}
                          onAdd={(p, variant) => changeQty(p, 1, variant)}
                          onRemove={(p, variant) => changeQty(p, -1, variant)}
                          product={product}
                          quantityFor={amountInCart}
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="py-12 text-center text-xs text-slate-500">
                      No cigarettes available to add.
                    </p>
                  )
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {visibleProducts.map((product) => {
                      const quantity = cart[cartKey(product.id)] || 0;
                      return (
                        <div
                          key={product.id}
                          className="flex h-full flex-col justify-between rounded-xl border border-slate-800 bg-[#111827] p-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <DietMark isVeg={product.isVeg} size={12} />
                              <span className="truncate text-xs font-semibold text-white">
                                {product.name}
                              </span>
                            </div>
                            <span className="mt-1 block text-[10px] font-semibold text-amber-400">
                              {formatCurrency(product.price)}
                            </span>
                          </div>
                          <div className="mt-2 h-8">
                            {quantity > 0 ? (
                              <div className="flex h-8 items-center justify-between rounded-lg border border-amber-500/40 bg-amber-500/10 px-1">
                                <button
                                  aria-label={`Remove one ${product.name}`}
                                  className="grid size-6 place-items-center rounded-md text-amber-200 hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                                  disabled={locked}
                                  onClick={() => changeQty(product, -1)}
                                  type="button"
                                >
                                  <Minus size={13} />
                                </button>
                                <span className="text-xs font-bold text-black">
                                  {quantity}
                                </span>
                                <button
                                  aria-label={`Add one ${product.name}`}
                                  className="grid size-6 place-items-center rounded-md bg-amber-400 text-slate-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
                                  disabled={locked}
                                  onClick={() => changeQty(product, 1)}
                                  type="button"
                                >
                                  <Plus size={13} />
                                </button>
                              </div>
                            ) : (
                              <button
                                className="flex h-8 w-full items-center justify-center gap-1 rounded-lg border border-slate-700 text-[11px] font-semibold text-slate-200 transition hover:border-amber-500 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
                                disabled={locked}
                                onClick={() => changeQty(product, 1)}
                                type="button"
                              >
                                <Plus size={13} /> Add
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            <form
              className="flex min-h-0 flex-col bg-[#070b15]"
              onSubmit={handleCounterCheckout}
            >
              <div className="border-b border-slate-800 p-4">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-300">
                  Order Summary ({cartEntries.length} items)
                </h3>
              </div>
              {pendingSaleBill && (
                <p className="mx-4 mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                  Bill {pendingSaleBill.billNumber} is created but payment is
                  not confirmed. Retry payment below; a duplicate sale will not
                  be created.
                </p>
              )}
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
                {cartEntries.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    Choose menu items to start a sale.
                  </p>
                ) : (
                  cartEntries.map(({ key, product, quantity, variant }) => (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-slate-200">
                          {product.name}
                          {variant ? ` (${variant === "LOOSE" ? "Loose" : "Pack"})` : ""}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {formatCurrency(unitPriceFor(product, variant))} ×{" "}
                          {quantity}
                        </p>
                      </div>
                      <span className="font-semibold text-white">
                        {formatCurrency(
                          unitPriceFor(product, variant) * quantity,
                        )}
                      </span>
                      {!pendingSaleBill && (
                        <button
                          aria-label={`Remove one ${product.name}`}
                          className="rounded p-1 text-rose-400 hover:bg-rose-500/10"
                          onClick={() => changeQty(product, -1, variant)}
                          type="button"
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>
                  ))
                )}
                <div className="space-y-1.5 border-t border-slate-800 pt-3 text-xs">
                  <div className="flex justify-between text-slate-400">
                    <span>Subtotal</span>
                    <span>{formatCurrency(cartTotal)}</span>
                  </div>
                  <div className="flex justify-between text-base font-extrabold text-cyan-300">
                    <span>TOTAL</span>
                    <span>{formatCurrency(cartTotal)}</span>
                  </div>
                </div>
              </div>
              <div className="space-y-3 border-t border-slate-800 p-4">
                <label className="block">
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Sell to
                  </span>
                  <select
                    className="w-full rounded-lg border border-slate-700 bg-[#111827] px-2.5 py-2 text-xs text-white"
                    disabled={Boolean(pendingSaleBill)}
                    onChange={(e) => setSelectedBillId(e.target.value)}
                    value={selectedBillId}
                  >
                    <option value="">Direct Counter Sale</option>
                    {openTabs.map((tab) => {
                      const tag = tab.table
                        ? `QR ${tab.table.label}`
                        : tab.sessions?.length || tab.gamingSession
                          ? "Game Tab"
                          : "Cafe Tab";
                      return (
                        <option key={tab.id} value={tab.id}>
                          [{tag}] {tab.tabName || tab.billNumber} (
                          {formatCurrency(tab.total)})
                        </option>
                      );
                    })}
                  </select>
                </label>
                {!selectedBillId && (
                  <div>
                    <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Payment Method
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        ["UPI", "UPI", Smartphone],
                        ["CASH", "Cash", Banknote],
                        ["CREDIT_CARD", "Card", CreditCard],
                      ].map(([method, label, Icon]) => (
                        <button
                          key={method}
                          className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-2 text-[10px] font-semibold ${paymentMode === method ? "border-cyan-400 bg-cyan-400/15 text-cyan-200" : "border-slate-700 text-slate-300"}`}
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
                <button
                  className="w-full rounded-lg bg-emerald-500 px-3 py-3 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                  disabled={submitting || cartEntries.length === 0}
                  type="submit"
                >
                  {submitting
                    ? "Processing…"
                    : selectedBillId
                      ? "Add Items to Tab"
                      : pendingSaleBill
                        ? `Retry Payment (${formatCurrency(Math.max(0, Number(pendingSaleBill.total) - Number(pendingSaleBill.amountPaid)))})`
                        : `Complete Sale (${formatCurrency(cartTotal)})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {cigModalOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <div
            aria-labelledby="cigarette-form-title"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0b0f15] p-5 shadow-2xl"
            role="dialog"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2
                className="flex items-center gap-2 text-sm font-bold text-white"
                id="cigarette-form-title"
              >
                <CigaretteIcon className="text-rose-400" size={16} />
                {cigEditingId ? "Edit Cigarette" : "Add Cigarette"}
              </h2>
              <button
                aria-label="Close cigarette form"
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
                onClick={closeCigaretteForm}
                type="button"
              >
                <X size={16} />
              </button>
            </div>
            <form className="space-y-3" onSubmit={handleSaveCigarette}>
              <label className="block">
                <span className="mb-1 block text-xs text-slate-400">
                  Cigarette / Brand Name
                </span>
                <input
                  autoComplete="off"
                  className="w-full rounded-xl border border-slate-700 bg-[#080c14] px-3 py-2 text-sm text-white"
                  onChange={(e) =>
                    setCigForm((f) => ({ ...f, name: e.target.value }))
                  }
                  placeholder="e.g. Gold Flake Kings"
                  required
                  value={cigForm.name}
                />
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs text-slate-400">
                    Pack Size (sticks)
                  </span>
                  <input
                    className="w-full rounded-xl border border-slate-700 bg-[#080c14] px-3 py-2 text-sm text-white"
                    min="1"
                    onChange={(e) =>
                      setCigForm((f) => ({ ...f, packSize: e.target.value }))
                    }
                    placeholder="20"
                    type="number"
                    value={cigForm.packSize}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-slate-400">
                    Pack Price ₹ (MRP)
                  </span>
                  <input
                    className="w-full rounded-xl border border-slate-700 bg-[#080c14] px-3 py-2 text-sm text-white"
                    min="0.01"
                    onChange={(e) =>
                      setCigForm((f) => ({ ...f, price: e.target.value }))
                    }
                    placeholder="340"
                    required
                    step="0.01"
                    type="number"
                    value={cigForm.price}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-slate-400">
                    Loose Price ₹ / stick
                  </span>
                  <input
                    className="w-full rounded-xl border border-slate-700 bg-[#080c14] px-3 py-2 text-sm text-white"
                    min="0"
                    onChange={(e) =>
                      setCigForm((f) => ({ ...f, loosePrice: e.target.value }))
                    }
                    placeholder="Optional"
                    step="0.01"
                    type="number"
                    value={cigForm.loosePrice}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-slate-400">
                    Cost Price ₹ (optional)
                  </span>
                  <input
                    className="w-full rounded-xl border border-slate-700 bg-[#080c14] px-3 py-2 text-sm text-white"
                    min="0"
                    onChange={(e) =>
                      setCigForm((f) => ({ ...f, costPrice: e.target.value }))
                    }
                    placeholder="Optional"
                    step="0.01"
                    type="number"
                    value={cigForm.costPrice}
                  />
                </label>
              </div>
              <p className="text-[11px] text-slate-500">
                Cigarettes appear only on the counter POS and are hidden from
                the QR menu and Menu Management.
              </p>
              <div className="flex gap-2 pt-1">
                <button
                  className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm text-slate-300 hover:text-white"
                  onClick={closeCigaretteForm}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                  disabled={cigSaving}
                  type="submit"
                >
                  {cigSaving
                    ? "Saving…"
                    : cigEditingId
                      ? "Save Changes"
                      : "Add Cigarette"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
