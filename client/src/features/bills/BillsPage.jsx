import {
  Ban,
  Banknote,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  HandCoins,
  IndianRupee,
  Loader2,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Smartphone,
  Split,
  UserPlus,
  Wallet,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { api, getErrorMessage } from "../auth/api";
import { useRealtime } from "../../realtime/SocketProvider";
import {
  formatCurrency,
  formatDateTime,
  newIdempotencyKey,
  statusBadgeClass,
} from "../../lib/format";
import { isAdminRole } from "../../lib/permissions";
import { ToastBridge } from "../../lib/toast";

const PAYMENT_METHOD_LABELS = {
  CASH: "Cash",
  UPI: "UPI",
  CREDIT_CARD: "Credit Card",
  CASH_UPI: "Cash + UPI",
};

const BILLS_PAGE_SIZE = 10;

function lightStatusBadgeClass(status) {
  switch (status) {
    case "PAID":
    case "SUCCEEDED":
    case "CLOSED":
      return "border-emerald-200 bg-emerald-50 text-emerald-600";
    case "PARTIALLY_PAID":
      return "border-amber-200 bg-amber-50 text-amber-600";
    case "PENDING":
      return "border-sky-200 bg-sky-50 text-sky-600";
    case "UNPAID":
      return "border-orange-200 bg-orange-50 text-orange-600";
    case "VOID":
    case "REVERSED":
    case "CANCELLED":
      return "border-rose-200 bg-rose-50 text-rose-600";
    default:
      return "border-slate-200 bg-slate-100 text-slate-600";
  }
}

function lightMethodBadgeClass(method) {
  if (method === "UPI") return "border-blue-200 bg-blue-50 text-blue-600";
  if (method === "CREDIT_CARD")
    return "border-fuchsia-200 bg-fuchsia-50 text-fuchsia-600";
  if (method === "CASH")
    return "border-emerald-200 bg-emerald-50 text-emerald-600";
  return "border-amber-200 bg-amber-50 text-amber-600";
}

function getItemTypeLabel(item) {
  if (item.type === "GAMING") return "Gaming";
  if (item.type === "ADJUSTMENT") return "Adjustment";
  const catType = item.product?.category?.type;
  if (catType === "FOOD" || catType === "SNACK") return "Food & Snacks";
  if (catType === "BEVERAGE") return "Beverage";
  if (catType === "CIGARETTE") return "Cigarette";
  return item.product?.category?.name || "Product";
}

function getGamingPlayerNames(bill) {
  const names = [
    ...(bill.gamingSession?.players || []),
    ...(bill.sessions || []).flatMap((session) => session.players || []),
  ]
    .map((player) => player.displayName)
    .filter(Boolean);
  return [...new Set(names)];
}

function getBillCustomer(bill) {
  const tabName = (bill.tabName || "").trim();
  // Tabs auto-named as "<Resource> Group" are not real customer names.
  const isAutoTabName = !tabName || / group$/i.test(tabName);
  if (!isAutoTabName) return tabName;
  const playerNames = getGamingPlayerNames(bill);
  if (playerNames.length) return playerNames.join(", ");
  const payerNames = (bill.payers || [])
    .map((payer) => payer.name)
    .filter(Boolean);
  if (payerNames.length) return payerNames.join(", ");
  return bill.table?.name || "Walk-in";
}

const GAME_TYPE_LABELS = {
  SNOOKER: "Snooker",
  POOL: "Pool",
  PLAYSTATION: "PS5",
};

function getBillGameType(bill) {
  const gameTypes = [
    bill.gamingSession?.gameType,
    ...(bill.sessions || []).map((session) => session.gameType),
  ].filter(Boolean);
  const unique = [...new Set(gameTypes)];
  if (unique.length) {
    return unique.map((type) => GAME_TYPE_LABELS[type] || type).join(" / ");
  }
  switch (bill.source) {
    case "QR_ORDER":
      return "QR Order";
    case "COUNTER_SALE":
      return "Counter Sale";
    case "GROUP_TAB":
      return "Group Tab";
    default:
      return "—";
  }
}

function getBillBreakdown(bill) {
  const items = bill.items || [];
  return {
    gamingSubtotal: items
      .filter((item) => item.type === "GAMING")
      .reduce((sum, item) => sum + Number(item.lineTotal), 0),
    foodSubtotal: items
      .filter((item) => item.type === "PRODUCT")
      .reduce((sum, item) => sum + Number(item.lineTotal), 0),
    discount: items
      .filter(
        (item) => item.type === "ADJUSTMENT" && Number(item.lineTotal) < 0,
      )
      .reduce((sum, item) => sum + Number(item.lineTotal), 0),
  };
}

function getPayerBalance(bill, payer) {
  const paid = (bill.payments || [])
    .filter(
      (payment) =>
        payment.status === "SUCCEEDED" && payment.billPayerId === payer.id,
    )
    .reduce((sum, payment) => sum + Number(payment.amount), 0);
  const allocated = Number(payer.allocated);
  return {
    paid,
    outstanding: Math.max(0, Math.round((allocated - paid) * 100) / 100),
  };
}

function round2(value) {
  return Math.round(Number(value) * 100) / 100;
}

function deriveSettlementMode(bill) {
  const billPayers = bill?.payers || [];
  const billItems = bill?.items || [];
  if (billPayers.length < 2 || !billItems.length) {
    return { mode: "SINGLE", payerId: billPayers[0]?.id || "" };
  }
  let singlePayerId = null;
  let singleOk = true;
  let equalOk = true;
  for (const item of billItems) {
    const shares = item.payerShares || [];
    if (item.billPayerId && shares.length === 0) {
      if (singlePayerId && singlePayerId !== item.billPayerId) singleOk = false;
      singlePayerId = item.billPayerId;
      equalOk = false;
    } else if (shares.length > 1) {
      singleOk = false;
      if (shares.length !== billPayers.length) {
        equalOk = false;
      } else {
        const amounts = shares.map((share) => Number(share.amount));
        if (Math.max(...amounts) - Math.min(...amounts) > 0.011)
          equalOk = false;
      }
    } else {
      singleOk = false;
      equalOk = false;
    }
  }
  if (singleOk && singlePayerId)
    return { mode: "SINGLE", payerId: singlePayerId };
  if (equalOk) return { mode: "EQUAL", payerId: "" };
  return { mode: "CUSTOM", payerId: "" };
}

function buildAllocationMap(bill) {
  const map = {};
  for (const payer of bill?.payers || []) {
    map[payer.id] = Number(payer.allocated || 0).toFixed(2);
  }
  return map;
}

function ReceiptDasher() {
  return <div className="my-2 border-t border-dashed border-slate-400" />;
}

function ReceiptRow({ label, value, strong = false }) {
  return (
    <div
      className={`flex items-start justify-between gap-3 ${strong ? "font-bold" : ""}`}
    >
      <span className="shrink-0 text-slate-500">{label}</span>
      <span className="text-right break-all text-slate-900">{value}</span>
    </div>
  );
}

function ThermalReceipt({ bill }) {
  const items = bill.items || [];
  const breakdown = getBillBreakdown(bill);
  const outstanding = Math.max(0, Number(bill.total) - Number(bill.amountPaid));
  const successfulPayments = (bill.payments || []).filter(
    (payment) => payment.status === "SUCCEEDED",
  );
  const paymentModes = [
    ...new Set(
      successfulPayments.map(
        (payment) => PAYMENT_METHOD_LABELS[payment.method] || payment.method,
      ),
    ),
  ];
  const references = successfulPayments
    .map((payment) => payment.reference)
    .filter(Boolean);
  const station = bill.gamingSession?.resourceLabel || bill.table?.name || "";

  return (
    <div className="mx-auto w-full max-w-[300px] rounded-lg border border-slate-300 bg-white p-5 font-mono text-[11px] leading-relaxed text-slate-900 shadow-sm">
      <div className="text-center">
        <p className="text-[14px] font-extrabold tracking-[0.2em]">CAFE 147</p>
        <p className="text-[10px] text-slate-500">
          Center, Plot no 11, Jalna Rd, near MGM, behind Air India Airline
          Office, Town Center, Cidco, Aurangabad
        </p>
        <p className="text-[10px] text-slate-500">Phone : +91 88201 47147</p>
      </div>
      <ReceiptDasher />
      <ReceiptRow label="Invoice No:" value={bill.billNumber} />
      <ReceiptRow label="Date & Time:" value={formatDateTime(bill.createdAt)} />
      <ReceiptRow label="Customer:" value={getBillCustomer(bill)} />
      {station && <ReceiptRow label="Station:" value={station} />}
      <ReceiptDasher />
      <div className="flex justify-between font-bold">
        <span>ITEM / SERVICE</span>
        <span>TOTAL</span>
      </div>
      <ReceiptDasher />
      {items.length === 0 ? (
        <p className="py-1 text-center text-slate-400">No items</p>
      ) : (
        items.map((item) => (
          <div
            className="flex items-start justify-between gap-2 py-0.5"
            key={item.id}
          >
            <span className="min-w-0 break-words">
              {item.description}
              {Number(item.quantity) > 1 ? ` × ${Number(item.quantity)}` : ""}
            </span>
            <span className="shrink-0 text-right">
              {formatCurrency(item.lineTotal)}
            </span>
          </div>
        ))
      )}
      <ReceiptDasher />
      <ReceiptRow
        label="Subtotal (Gaming):"
        value={formatCurrency(breakdown.gamingSubtotal)}
      />
      <ReceiptRow
        label="Subtotal (Food):"
        value={formatCurrency(breakdown.foodSubtotal)}
      />
      {breakdown.discount < 0 && (
        <ReceiptRow
          label="Discount:"
          value={formatCurrency(breakdown.discount)}
        />
      )}
      <ReceiptDasher />
      <div className="flex items-start justify-between gap-3 text-[13px] font-bold">
        <span>GRAND TOTAL:</span>
        <span>{formatCurrency(bill.total)}</span>
      </div>
      <ReceiptRow label="Paid:" value={formatCurrency(bill.amountPaid)} />
      <ReceiptRow
        label="Balance Due:"
        value={formatCurrency(outstanding)}
        strong={outstanding > 0}
      />
      <ReceiptDasher />
      <ReceiptRow
        label="Payment Status:"
        value={String(bill.status || "").replace("_", " ")}
      />
      <ReceiptRow
        label="Payment Mode:"
        value={paymentModes.length ? paymentModes.join(" + ") : "—"}
      />
      {references.length > 0 && (
        <ReceiptRow label="Ref / UTR:" value={references.join(", ")} />
      )}
      <ReceiptDasher />
      <p className="text-center text-[10px] text-slate-500">
        Thank you for visiting Cafe 147!
      </p>
      <p className="text-center text-[10px] text-slate-400">
        Please keep this receipt for your records.
      </p>
    </div>
  );
}

function buildThermalPdf(doc, bill) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 5;
  const contentWidth = pageWidth - margin * 2;
  const items = bill.items || [];
  const breakdown = getBillBreakdown(bill);
  const outstanding = Math.max(0, Number(bill.total) - Number(bill.amountPaid));
  const successfulPayments = (bill.payments || []).filter(
    (payment) => payment.status === "SUCCEEDED",
  );
  const paymentModes = [
    ...new Set(
      successfulPayments.map(
        (payment) => PAYMENT_METHOD_LABELS[payment.method] || payment.method,
      ),
    ),
  ];
  const references = successfulPayments
    .map((payment) => payment.reference)
    .filter(Boolean);
  const station = bill.gamingSession?.resourceLabel || bill.table?.name || "";
  const money = (value) => `Rs ${Number(value || 0).toFixed(2)}`;
  let y = 9;

  const newPageIfNeeded = (needed = 6) => {
    if (y + needed > pageHeight - 6) {
      doc.addPage([pageWidth, pageHeight], "portrait");
      y = 12;
    }
  };
  const dashes = () => {
    doc.setDrawColor(140, 140, 140);
    doc.setLineDashPattern([0.7, 0.7], 0);
    doc.line(margin, y, pageWidth - margin, y);
    doc.setLineDashPattern([], 0);
    y += 4;
  };
  const row = (label, value, bold = false) => {
    newPageIfNeeded();
    doc.setFont("courier", bold ? "bold" : "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(20, 20, 20);
    doc.text(label, margin, y);
    doc.text(String(value), pageWidth - margin, y, { align: "right" });
    y += 3.6;
  };

  doc.setFont("courier", "bold");
  doc.setFontSize(12);
  doc.setTextColor(20, 20, 20);
  doc.text("CAFE 147", pageWidth / 2, y, { align: "center" });
  y += 4;
  doc.setFont("courier", "normal");
  doc.setFontSize(6.5);
  doc.setTextColor(90, 90, 90);
  doc.text(
    doc.splitTextToSize(
      "Center, Plot no 11, Jalna Rd, near MGM, behind Air India Airline Office, Town Center, Cidco, Aurangabad",
      contentWidth,
    ),
    pageWidth / 2,
    y,
    { align: "center" },
  );
  y += 8;
  doc.text("Phone : +91 88201 47147", pageWidth / 2, y, { align: "center" });
  y += 4;

  dashes();
  row("Invoice No:", bill.billNumber);
  row("Date & Time:", formatDateTime(bill.createdAt));
  row("Customer:", getBillCustomer(bill));
  if (station) row("Station:", station);
  dashes();

  doc.setFont("courier", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(20, 20, 20);
  doc.text("ITEM / SERVICE", margin, y);
  doc.text("TOTAL", pageWidth - margin, y, { align: "right" });
  y += 2.5;
  dashes();

  doc.setFont("courier", "normal");
  doc.setFontSize(7);
  for (const item of items) {
    const amountText = money(item.lineTotal);
    const amountWidth = doc.getTextWidth(amountText);
    const label = `${item.description}${
      Number(item.quantity) > 1 ? ` x${Number(item.quantity)}` : ""
    }`;
    const descriptionLines = doc.splitTextToSize(
      label,
      Math.max(20, contentWidth - amountWidth - 2),
    );
    newPageIfNeeded(descriptionLines.length * 3.2 + 2);
    doc.setTextColor(20, 20, 20);
    doc.text(descriptionLines, margin, y);
    doc.text(amountText, pageWidth - margin, y, { align: "right" });
    y += descriptionLines.length * 3.2 + 1.2;
  }
  if (!items.length) {
    doc.text("No items", pageWidth / 2, y, { align: "center" });
    y += 3;
  }
  dashes();

  row("Subtotal (Gaming):", money(breakdown.gamingSubtotal));
  row("Subtotal (Food):", money(breakdown.foodSubtotal));
  if (breakdown.discount < 0) row("Discount:", money(breakdown.discount));
  dashes();

  doc.setFont("courier", "bold");
  doc.setFontSize(9);
  doc.setTextColor(20, 20, 20);
  doc.text("GRAND TOTAL:", margin, y);
  doc.text(money(bill.total), pageWidth - margin, y, { align: "right" });
  y += 4.5;
  row("Paid:", money(bill.amountPaid));
  row("Balance Due:", money(outstanding), outstanding > 0);
  dashes();
  row("Payment Status:", String(bill.status || "").replace("_", " "));
  row("Payment Mode:", paymentModes.length ? paymentModes.join(" + ") : "-");
  if (references.length) row("Ref / UTR:", references.join(", "));
  dashes();

  doc.setFont("courier", "normal");
  doc.setFontSize(6.5);
  doc.setTextColor(90, 90, 90);
  doc.text("Thank you for visiting Cafe 147!", pageWidth / 2, y, {
    align: "center",
  });
  y += 3;
  doc.text("Please keep this receipt for your records.", pageWidth / 2, y, {
    align: "center",
  });

  return doc;
}

export default function BillsPage() {
  const { user } = useAuth();
  const { revision } = useRealtime();
  const [searchParams] = useSearchParams();
  const requestedBillId = searchParams.get("bill");
  const [bills, setBills] = useState([]);
  const [products, setProducts] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const selectedIdRef = useRef(null);
  const addProductIdRef = useRef("");
  const [statusFilter, setStatusFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [billPage, setBillPage] = useState(1);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [totalBills, setTotalBills] = useState(0);
  const [billDetailsOpen, setBillDetailsOpen] = useState(false);
  const [downloadingBillId, setDownloadingBillId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [addItemOpen, setAddItemOpen] = useState(false);
  const [addType, setAddType] = useState("PRODUCT");
  const [addProductId, setAddProductId] = useState("");
  const [addQty, setAddQty] = useState(1);
  const [adjDesc, setAdjDesc] = useState("");
  const [adjPrice, setAdjPrice] = useState("");
  const [addItemPayerId, setAddItemPayerId] = useState("");

  const [newPayerNames, setNewPayerNames] = useState("");

  const [payPayerId, setPayPayerId] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("CASH");
  const [payRef, setPayRef] = useState("");
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const paymentInProgressRef = useRef(false);
  const paymentIdempotencyKeyRef = useRef(newIdempotencyKey());

  const [writeOffReason, setWriteOffReason] = useState("");
  const [closeModalOpen, setCloseModalOpen] = useState(false);

  const [detailMode, setDetailMode] = useState("collect");
  const [settlementMode, setSettlementMode] = useState("SINGLE");
  const [settlementPayerId, setSettlementPayerId] = useState("");
  const [customShares, setCustomShares] = useState({});
  const [paySplitCash, setPaySplitCash] = useState("");
  const [paySplitUpi, setPaySplitUpi] = useState("");

  const loadData = useCallback(
    async (keepSelected = true) => {
      try {
        const params = new URLSearchParams();
        if (statusFilter) params.set("status", statusFilter);
        if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
        params.set("page", String(billPage));
        params.set("pageSize", String(BILLS_PAGE_SIZE));

        const [billsRes, prodRes] = await Promise.all([
          api.get(`/bills?${params.toString()}`),
          api.get("/catalog/products?active=true"),
        ]);
        let nextBills = billsRes.data.bills;
        setTotalBills(billsRes.data.total ?? nextBills.length);
        setProducts(prodRes.data.products);
        if (prodRes.data.products.length && !addProductIdRef.current) {
          addProductIdRef.current = prodRes.data.products[0].id;
          setAddProductId(addProductIdRef.current);
        }
        // A deep link (?bill=...) can point at an invoice that is not on the
        // current page, so fetch it directly and show it alongside the page.
        if (
          requestedBillId &&
          !nextBills.some((b) => b.id === requestedBillId)
        ) {
          try {
            const { data } = await api.get(`/bills/${requestedBillId}`);
            if (data.bill) nextBills = [data.bill, ...nextBills];
          } catch {
            // Ignore — fall back to the first bill on the page.
          }
        }
        setBills(nextBills);
        if (
          !keepSelected ||
          !nextBills.some((b) => b.id === selectedIdRef.current)
        ) {
          const preferred = nextBills.find((b) => b.id === requestedBillId);
          selectedIdRef.current = preferred?.id || nextBills[0]?.id || null;
          setSelectedId(selectedIdRef.current);
        }
        setError("");
      } catch (requestError) {
        setError(getErrorMessage(requestError));
      } finally {
        setLoading(false);
      }
    },
    [requestedBillId, statusFilter, debouncedSearch, billPage],
  );

  const loadDataRef = useRef(loadData);
  useEffect(() => {
    loadDataRef.current = loadData;
  }, [loadData]);

  useEffect(() => {
    Promise.resolve().then(() => loadData(false));
  }, [loadData]);

  // Refresh tabs as soon as any client changes data while keeping the current
  // selection and in-progress form untouched.
  useEffect(() => {
    if (!revision) return undefined;
    Promise.resolve().then(() => loadDataRef.current(true));
    return undefined;
  }, [revision]);

  // Debounce the search box so typing does not fire a request per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setBillPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const selectedBill = bills.find((b) => b.id === selectedId) || null;
  const items = selectedBill?.items || [];
  const payers = selectedBill?.payers || [];
  const payments = selectedBill?.payments || [];
  const remaining = selectedBill
    ? Math.max(0, Number(selectedBill.total) - Number(selectedBill.amountPaid))
    : 0;
  const selectedPaymentPayer = payers.find((payer) => payer.id === payPayerId);
  const paymentLimit = selectedPaymentPayer
    ? getPayerBalance(selectedBill, selectedPaymentPayer).outstanding
    : remaining;
  const unassignedCount = items.filter(
    (item) => !item.billPayerId && (item.payerShares || []).length === 0,
  ).length;
  const isEditable =
    Boolean(selectedBill) &&
    selectedBill.status !== "VOID" &&
    !selectedBill.closedAt;
  const canCollect = isEditable && remaining > 0.005;
  const collectBlocked = payers.length > 0 && unassignedCount > 0;
  const canSplitSettlement = payers.length >= 2;
  const equalShareAmount =
    selectedBill && canSplitSettlement
      ? round2(Number(selectedBill.total) / payers.length)
      : 0;
  const customShareTotal = payers.reduce(
    (sum, payer) => sum + Number(customShares[payer.id] || 0),
    0,
  );
  const customShareRemaining = selectedBill
    ? round2(Number(selectedBill.total) - customShareTotal)
    : 0;
  const gamingItems = items.filter((item) => item.type === "GAMING");
  const foodItems = items.filter((item) => item.type === "PRODUCT");
  const otherItems = items.filter((item) => item.type === "ADJUSTMENT");
  const renderBillItem = (item) => (
    <div
      className="flex items-center justify-between gap-3 border-b border-slate-200 py-2 last:border-b-0"
      key={item.id}
    >
      <div className="min-w-0">
        <p
          className="truncate text-xs font-semibold text-slate-900"
          title={item.description}
        >
          {item.description}
        </p>
        <p className="text-[10px] text-slate-400">
          {getItemTypeLabel(item)} · {Number(item.quantity)} ×{" "}
          {formatCurrency(item.unitPrice)}
        </p>
      </div>
      <span className="shrink-0 text-right text-xs font-bold text-slate-900">
        {formatCurrency(item.lineTotal)}
      </span>
    </div>
  );
  const activeTabSessions = [
    ...(selectedBill?.gamingSession ? [selectedBill.gamingSession] : []),
    ...(selectedBill?.sessions || []),
  ].filter((s) => s.status === "ACTIVE");
  // Search + paging run on the server, so `bills` is already the current page.
  const pagedBills = bills;
  const totalPages = Math.max(1, Math.ceil(totalBills / BILLS_PAGE_SIZE));
  const currentPage = Math.min(billPage, totalPages);
  const pageStart = (currentPage - 1) * BILLS_PAGE_SIZE;
  const pageNumbers = (() => {
    const windowSize = 5;
    let start = Math.max(1, currentPage - Math.floor(windowSize / 2));
    const end = Math.min(totalPages, start + windowSize - 1);
    start = Math.max(1, end - windowSize + 1);
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  })();

  async function handleAddItem(event) {
    event.preventDefault();
    if (!selectedBill) return;
    setError("");
    setNotice("");
    try {
      await api.post(`/bills/${selectedBill.id}/items`, {
        type: addType,
        ...(addType === "PRODUCT"
          ? { productId: addProductId, quantity: Number(addQty) }
          : {
              description: adjDesc.trim(),
              quantity: 1,
              unitPrice: Number(adjPrice),
            }),
        billPayerId: addItemPayerId || null,
      });
      setAddItemOpen(false);
      setAddQty(1);
      setAdjDesc("");
      setAdjPrice("");
      setNotice("Item added to tab.");
      await loadData(true);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function handleAddPayers(event) {
    event.preventDefault();
    if (!selectedBill) return;
    const names = newPayerNames
      .split(",")
      .map((n) => n.trim())
      .filter(Boolean);
    if (!names.length) return;
    setError("");
    try {
      await api.put(`/bills/${selectedBill.id}/payers`, {
        payers: names.map((name) => ({ name })),
      });
      setNewPayerNames("");
      setNotice("Added payer(s) to tab.");
      await loadData(true);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  function syncPayDefaults(bill) {
    const current = (bill.payers || []).find(
      (entry) => entry.id === payPayerId,
    );
    const next =
      current && getPayerBalance(bill, current).outstanding > 0
        ? current
        : (bill.payers || []).find(
            (entry) => getPayerBalance(bill, entry).outstanding > 0,
          );
    setPayPayerId(next?.id || "");
    setPayAmount(
      next ? getPayerBalance(bill, next).outstanding.toFixed(2) : "",
    );
  }

  async function applySettlement(payload) {
    if (!selectedBill || paymentSubmitting) return;
    setError("");
    setNotice("");
    try {
      const { data } = await api.put(
        `/bills/${selectedBill.id}/settlement`,
        payload,
      );
      setBills((currentBills) =>
        currentBills.map((bill) =>
          bill.id === data.bill.id ? data.bill : bill,
        ),
      );
      const derived = deriveSettlementMode(data.bill);
      setSettlementMode(derived.mode);
      setSettlementPayerId(derived.payerId);
      setCustomShares(buildAllocationMap(data.bill));
      syncPayDefaults(data.bill);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  function handleSelectSettlementMode(mode) {
    if (!selectedBill || !isEditable) return;
    if (mode === "EQUAL") {
      if (payers.length < 2) return;
      applySettlement({
        mode: "EQUAL",
        splitPayerIds: payers.map((payer) => payer.id),
      });
      return;
    }
    if (mode === "CUSTOM") {
      setCustomShares(buildAllocationMap(selectedBill));
    }
    setSettlementMode(mode);
  }

  function handleSelectSinglePayer(payerId) {
    setSettlementPayerId(payerId);
    applySettlement({ mode: "SINGLE", billPayerId: payerId });
  }

  function handleApplyCustomShares() {
    if (!selectedBill || !isEditable) return;
    const total = round2(
      payers.reduce(
        (sum, payer) => sum + Number(customShares[payer.id] || 0),
        0,
      ),
    );
    if (Math.abs(total - Number(selectedBill.total)) > 0.001) {
      setError(
        `Custom shares must add up to ${formatCurrency(selectedBill.total)}.`,
      );
      return;
    }
    applySettlement({
      mode: "CUSTOM",
      customShares: payers.map((payer) => ({
        billPayerId: payer.id,
        amount: Number(customShares[payer.id] || 0),
      })),
    });
  }

  function selectPaymentPayer(payerId, payerRemaining) {
    setPayPayerId(payerId);
    setPayAmount(payerRemaining.toFixed(2));
    setPayMethod("CASH");
    setPayRef("");
    setPaySplitCash("");
    setPaySplitUpi("");
    paymentIdempotencyKeyRef.current = newIdempotencyKey();
  }

  async function handleCollectPayment(event) {
    if (event) event.preventDefault();
    if (!selectedBill || paymentInProgressRef.current) return;
    if (!isEditable) return;
    setError("");
    setNotice("");
    if (payers.length > 0 && !payPayerId) {
      setError("Select who is paying.");
      return;
    }
    if (collectBlocked) {
      setError("Assign every bill item to a payer before collecting payment.");
      return;
    }

    const limit = paymentLimit;
    let payments;
    if (payMethod === "CASH_UPI") {
      const cash = round2(Number(paySplitCash) || 0);
      const upi = round2(Number(paySplitUpi) || 0);
      if (cash <= 0 && upi <= 0) {
        setError("Enter the cash and/or UPI amount.");
        return;
      }
      if (cash < 0 || upi < 0) {
        setError("Payment amounts cannot be negative.");
        return;
      }
      if (cash + upi > limit + 0.001) {
        setError(`Cash + UPI cannot exceed ${formatCurrency(limit)}.`);
        return;
      }
      payments = [];
      if (cash > 0) payments.push({ method: "CASH", amount: cash });
      if (upi > 0)
        payments.push({
          method: "UPI",
          amount: upi,
          reference: payRef.trim() || null,
        });
    } else {
      const amount = round2(payAmount);
      if (!amount || amount <= 0 || amount > limit + 0.001) {
        setError(`Enter a payment between ₹0.01 and ${formatCurrency(limit)}.`);
        return;
      }
      payments = [
        { method: payMethod, amount, reference: payRef.trim() || null },
      ];
    }

    paymentInProgressRef.current = true;
    setPaymentSubmitting(true);
    try {
      const { data } = await api.post(
        `/bills/${selectedBill.id}/payments${payments.length > 1 ? "/split" : ""}`,
        payments.length > 1
          ? {
              billPayerId: payPayerId || null,
              idempotencyKey: paymentIdempotencyKeyRef.current,
              payments,
            }
          : {
              ...payments[0],
              billPayerId: payPayerId || null,
              idempotencyKey: paymentIdempotencyKeyRef.current,
            },
      );
      setBills((currentBills) =>
        currentBills.map((bill) =>
          bill.id === data.bill.id ? data.bill : bill,
        ),
      );
      const collectedTotal = round2(
        payments.reduce((sum, payment) => sum + payment.amount, 0),
      );
      setNotice(
        `Collected ${formatCurrency(collectedTotal)} on ${data.bill.billNumber}.`,
      );
      paymentIdempotencyKeyRef.current = newIdempotencyKey();
      setPaySplitCash("");
      setPaySplitUpi("");
      const selectedPayer = (data.bill.payers || []).find(
        (payer) => payer.id === payPayerId,
      );
      const nextAmount = selectedPayer
        ? getPayerBalance(data.bill, selectedPayer).outstanding
        : Math.max(0, Number(data.bill.total) - Number(data.bill.amountPaid));
      setPayAmount(nextAmount > 0 ? nextAmount.toFixed(2) : "");
      await loadData(true);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      paymentInProgressRef.current = false;
      setPaymentSubmitting(false);
    }
  }

  async function handleCloseTab(event) {
    event.preventDefault();
    if (!selectedBill) return;
    setError("");
    setNotice("");
    try {
      const { data } = await api.post(`/bills/${selectedBill.id}/close`, {
        ...(remaining > 0.01 && writeOffReason.trim()
          ? { writeOffReason: writeOffReason.trim() }
          : {}),
      });
      setCloseModalOpen(false);
      setWriteOffReason("");
      setNotice(`Tab ${data.bill.billNumber} closed.`);
      await loadData(true);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function handleReversePayment(paymentId) {
    const reason = window.prompt("Enter reversal reason:");
    if (!reason || reason.trim().length < 3) return;
    setError("");
    try {
      await api.post(`/bills/payments/${paymentId}/reverse`, {
        reversalReason: reason.trim(),
      });
      setNotice("Payment reversed.");
      await loadData(true);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function handleVoidBill() {
    if (
      !selectedBill ||
      !window.confirm(`Void tab ${selectedBill.billNumber}?`)
    )
      return;
    setError("");
    try {
      await api.post(`/bills/${selectedBill.id}/void`);
      setNotice(`Tab ${selectedBill.billNumber} voided.`);
      await loadData(true);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  function openBillDetails(bill) {
    selectedIdRef.current = bill.id;
    setSelectedId(bill.id);
    setBillDetailsOpen(true);
    const billRemaining = Math.max(
      0,
      Number(bill.total) - Number(bill.amountPaid),
    );
    const isCollectible =
      bill.status !== "VOID" && !bill.closedAt && billRemaining > 0.005;
    setDetailMode(isCollectible ? "collect" : "receipt");
    const firstUnpaidPayer = (bill.payers || []).find(
      (payer) => getPayerBalance(bill, payer).outstanding > 0,
    );
    setPayPayerId(firstUnpaidPayer?.id || "");
    setPayAmount(
      (firstUnpaidPayer
        ? getPayerBalance(bill, firstUnpaidPayer).outstanding
        : billRemaining
      ).toFixed(2),
    );
    setPayMethod("CASH");
    setPayRef("");
    setPaySplitCash("");
    setPaySplitUpi("");
    const derived = deriveSettlementMode(bill);
    setSettlementMode(derived.mode);
    setSettlementPayerId(derived.payerId);
    setCustomShares(buildAllocationMap(bill));
    setWriteOffReason("");
    paymentIdempotencyKeyRef.current = newIdempotencyKey();
    setNotice("");
    setError("");
  }

  async function handleDownloadBillPdf(bill) {
    setDownloadingBillId(bill.id);
    setError("");
    try {
      const { jsPDF } = await import("jspdf");
      buildThermalPdf(
        new jsPDF({ unit: "mm", format: [80, 297], orientation: "portrait" }),
        bill,
      ).save(`${bill.billNumber}.pdf`);
      setNotice(`Downloaded ${bill.billNumber}.pdf.`);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setDownloadingBillId(null);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Invoices &amp; Billing
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              All gaming sessions, POS orders, payments, and printable invoices.
            </p>
          </div>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
          <label className="relative min-w-[210px] flex-1 lg:flex-none">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
              size={15}
            />
            <input
              aria-label="Search invoices"
              className="w-full rounded-lg border border-slate-800 bg-[#101722] py-2 pl-9 pr-3 text-xs text-white placeholder:text-slate-500"
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setBillPage(1);
              }}
              placeholder="Search invoice #, customer..."
              value={searchQuery}
            />
          </label>
          <select
            aria-label="Filter invoices by status"
            className="rounded-lg border border-slate-800 bg-[#101722] px-3 py-2 text-xs text-white"
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setBillPage(1);
            }}
            value={statusFilter}
          >
            <option value="">All Statuses</option>
            <option value="UNPAID">Unpaid</option>
            <option value="PARTIALLY_PAID">Partially Paid</option>
            <option value="PAID">Paid</option>
            <option value="VOID">Void</option>
          </select>
        </div>
      </header>

      <ToastBridge error={error} notice={notice} />

      <section className="overflow-hidden rounded-xl border border-slate-800 bg-[#101722] shadow-sm">
        {loading ? (
          <p className="p-8 text-center text-sm text-slate-400">
            Loading invoices…
          </p>
        ) : (
          <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1120px] border-collapse text-left text-xs">
              <thead className="border-b border-slate-800 bg-[#0b0f15] text-[10px] uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-3 py-3">Invoice #</th>
                  <th className="px-3 py-3">Date &amp; Time</th>
                  <th className="px-3 py-3">Customer</th>
                  <th className="px-3 py-3">Type</th>
                  <th className="px-3 py-3 text-right">Gaming subtotal</th>
                  <th className="px-3 py-3 text-right">Food subtotal</th>
                  <th className="px-3 py-3 text-right">Grand total</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {pagedBills.map((bill) => {
                  const breakdown = getBillBreakdown(bill);
                  return (
                    <tr
                      className="bg-[#101722] hover:bg-[#151e2b]"
                      key={bill.id}
                    >
                      <td className="px-3 py-3 font-mono font-bold text-cyan-300">
                        {bill.billNumber}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-300">
                        {formatDateTime(bill.createdAt)}
                      </td>
                      <td className="max-w-[170px] px-3 py-3">
                        <p className="truncate font-semibold text-slate-100">
                          {getBillCustomer(bill)}
                        </p>
                        {bill.table?.name && (
                          <p className="mt-0.5 truncate text-[10px] text-slate-500">
                            {bill.table.name}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-300">
                        {getBillGameType(bill)}
                      </td>
                      <td className="px-3 py-3 text-right text-slate-200">
                        {formatCurrency(breakdown.gamingSubtotal)}
                      </td>
                      <td className="px-3 py-3 text-right text-slate-200">
                        {formatCurrency(breakdown.foodSubtotal)}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-cyan-300">
                        {formatCurrency(bill.total)}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(bill.status)}`}
                        >
                          {bill.status.replace("_", " ")}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-1.5">
                          <button
                            aria-label={`View bill ${bill.billNumber}`}
                            className="grid size-8 place-items-center rounded-lg border border-slate-700 bg-[#1a2533] text-cyan-300 hover:border-cyan-500/50 hover:bg-cyan-500/10"
                            onClick={() => openBillDetails(bill)}
                            title="View bill"
                            type="button"
                          >
                            <Eye size={15} />
                          </button>
                          <button
                            aria-label={`Download PDF for ${bill.billNumber}`}
                            className="grid size-8 place-items-center rounded-lg border border-slate-700 bg-[#1a2533] text-emerald-300 hover:border-emerald-500/50 hover:bg-emerald-500/10 disabled:opacity-50"
                            disabled={downloadingBillId === bill.id}
                            onClick={() => handleDownloadBillPdf(bill)}
                            title="Download invoice PDF"
                            type="button"
                          >
                            <Download size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!bills.length && (
                  <tr>
                    <td
                      className="px-4 py-10 text-center text-slate-400"
                      colSpan="9"
                    >
                      {debouncedSearch.trim()
                        ? "No invoices match your search."
                        : "No invoices found."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {totalBills > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-3 py-3 text-xs text-slate-400">
              <p>
                Showing{" "}
                <span className="font-semibold text-slate-200">{pageStart + 1}</span>
                –
                <span className="font-semibold text-slate-200">
                  {pageStart + bills.length}
                </span>{" "}
                of{" "}
                <span className="font-semibold text-slate-200">
                  {totalBills}
                </span>{" "}
                invoices
              </p>
              <div className="flex items-center gap-1">
                <button
                  className="rounded-lg border border-slate-700 bg-[#1a2533] px-2.5 py-1.5 font-semibold text-slate-200 transition hover:border-cyan-500/50 hover:bg-cyan-500/10 disabled:cursor-not-allowed disabled:opacity-40"
                  disabled={currentPage <= 1}
                  onClick={() => setBillPage((p) => Math.max(1, p - 1))}
                  type="button"
                >
                  Prev
                </button>
                {pageNumbers.map((n) => (
                  <button
                    className={`min-w-8 rounded-lg border px-2.5 py-1.5 font-semibold transition ${
                      n === currentPage
                        ? "border-cyan-500/60 bg-cyan-500/15 text-cyan-300"
                        : "border-slate-700 bg-[#1a2533] text-slate-300 hover:border-cyan-500/50 hover:bg-cyan-500/10"
                    }`}
                    key={n}
                    onClick={() => setBillPage(n)}
                    type="button"
                  >
                    {n}
                  </button>
                ))}
                <button
                  className="rounded-lg border border-slate-700 bg-[#1a2533] px-2.5 py-1.5 font-semibold text-slate-200 transition hover:border-cyan-500/50 hover:bg-cyan-500/10 disabled:cursor-not-allowed disabled:opacity-40"
                  disabled={currentPage >= totalPages}
                  onClick={() => setBillPage((p) => Math.min(totalPages, p + 1))}
                  type="button"
                >
                  Next
                </button>
              </div>
            </div>
          )}
          </>
        )}
      </section>

      {billDetailsOpen && selectedBill && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 p-2 sm:p-4">
          <div
            aria-labelledby="bill-details-title"
            aria-modal="true"
            className="mx-auto my-2 flex h-[94vh] w-full max-w-7xl flex-col rounded-2xl bg-white p-4 shadow-2xl sm:my-4 sm:p-5"
            role="dialog"
          >
            <header className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">
                  Cafe 147 · Invoice &amp; Billing
                </p>
                <h2
                  className="mt-1 truncate text-base font-bold text-slate-900"
                  id="bill-details-title"
                >
                  Bill Details · {selectedBill.billNumber}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex rounded-full bg-slate-100 p-1">
                  {canCollect && (
                    <button
                      className={`rounded-full px-3.5 py-1.5 text-[11px] font-semibold transition ${detailMode === "collect" ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-500 hover:text-slate-700"}`}
                      onClick={() => setDetailMode("collect")}
                      type="button"
                    >
                      Collect
                    </button>
                  )}
                  <button
                    className={`rounded-full px-3.5 py-1.5 text-[11px] font-semibold transition ${detailMode === "receipt" ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-500 hover:text-slate-700"}`}
                    onClick={() => setDetailMode("receipt")}
                    type="button"
                  >
                    View Bill
                  </button>
                </div>
                {isEditable && (
                  <>
                    <button
                      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={
                        (remaining > 0.01 && !isAdminRole(user?.role)) ||
                        activeTabSessions.length > 0 ||
                        unassignedCount > 0
                      }
                      onClick={() => setCloseModalOpen(true)}
                      title={
                        remaining > 0.01 && !isAdminRole(user?.role)
                          ? "An administrator must authorize a write-off before closing with an outstanding balance."
                          : undefined
                      }
                      type="button"
                    >
                      <CheckCircle2 size={13} className="text-emerald-600" />{" "}
                      Close Tab
                    </button>
                    {isAdminRole(user?.role) &&
                      Number(selectedBill.amountPaid) === 0 && (
                        <button
                          className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 px-3 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                          onClick={handleVoidBill}
                          type="button"
                        >
                          <Ban size={13} /> Void Tab
                        </button>
                      )}
                  </>
                )}
                <button
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 px-3 py-1.5 text-[11px] font-semibold text-emerald-600 hover:bg-emerald-50 disabled:opacity-50"
                  disabled={downloadingBillId === selectedBill.id}
                  onClick={() => handleDownloadBillPdf(selectedBill)}
                  type="button"
                >
                  <Download size={13} /> Invoice
                </button>
                <button
                  aria-label="Close bill details"
                  className="rounded-full border border-slate-200 p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  onClick={() => setBillDetailsOpen(false)}
                  type="button"
                >
                  <X size={15} />
                </button>
              </div>
            </header>
            {detailMode === "receipt" ? (
              <div className="mt-3 min-h-0 flex-1 overflow-y-auto pr-1">
                <ThermalReceipt bill={selectedBill} />
              </div>
            ) : (
              <div className="mt-3 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
                {/* Summary strip */}
                <section className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Receipt size={18} className="text-emerald-600" />
                        <h3 className="truncate text-sm font-bold text-slate-900">
                          {selectedBill.tabName || selectedBill.billNumber}
                        </h3>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${lightStatusBadgeClass(selectedBill.status)}`}
                        >
                          Payment Status:{" "}
                          {selectedBill.status.replace("_", " ")}
                        </span>
                        {selectedBill.closedAt && (
                          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600">
                            Closed
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Customer:{" "}
                        <strong className="text-slate-700">
                          {getBillCustomer(selectedBill)}
                        </strong>
                        {" · "}Created {formatDateTime(selectedBill.createdAt)}
                      </p>
                      {activeTabSessions.length > 0 && (
                        <p className="mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-600">
                          Active gaming session:{" "}
                          {activeTabSessions
                            .map((s) => s.resourceLabel)
                            .join(", ")}
                          <Link className="underline" to="/gaming">
                            End on Floor before closing
                          </Link>
                        </p>
                      )}
                    </div>
                    <div className="grid shrink-0 grid-cols-3 gap-4 rounded-xl border border-slate-200 bg-white px-4 py-2 text-right">
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-slate-400">
                          Total
                        </p>
                        <p className="text-sm font-bold text-slate-900">
                          {formatCurrency(selectedBill.total)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-slate-400">
                          Paid
                        </p>
                        <p className="text-sm font-bold text-emerald-600">
                          {formatCurrency(selectedBill.amountPaid)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-slate-400">
                          Outstanding
                        </p>
                        <p
                          className={`text-sm font-bold ${remaining > 0 ? "text-rose-600" : "text-emerald-600"}`}
                        >
                          {formatCurrency(remaining)}
                        </p>
                      </div>
                    </div>
                  </div>
                </section>

                <div className="grid gap-3 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.05fr)_minmax(0,1.05fr)]">
                  {/* Bill items */}
                  <section className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Bill items ({items.length})
                      </h4>
                      {isEditable && (
                        <button
                          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-emerald-600 hover:bg-emerald-50"
                          onClick={() => setAddItemOpen(true)}
                          type="button"
                        >
                          <Plus size={12} /> Add Items
                        </button>
                      )}
                    </div>
                    {unassignedCount > 0 && (
                      <p className="mt-1 text-[10px] font-semibold text-amber-600">
                        Pick a settlement mode
                      </p>
                    )}
                    {gamingItems.length > 0 && (
                      <div className="mt-2">
                        <h5 className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                          Game session charges
                        </h5>
                        {gamingItems.map(renderBillItem)}
                      </div>
                    )}
                    {foodItems.length > 0 && (
                      <div className="mt-2">
                        <h5 className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                          Food &amp; refreshments
                        </h5>
                        {foodItems.map(renderBillItem)}
                      </div>
                    )}
                    {otherItems.length > 0 && (
                      <div className="mt-2">
                        <h5 className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                          Other charges
                        </h5>
                        {otherItems.map(renderBillItem)}
                      </div>
                    )}
                    {!items.length && (
                      <p className="py-2 text-xs text-slate-400">
                        No bill items.
                      </p>
                    )}
                    <div className="mt-3 flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                      <span>Grand total</span>
                      <span>{formatCurrency(selectedBill.total)}</span>
                    </div>
                    <div className="mt-1 flex justify-between text-[11px] text-slate-500">
                      <span>Paid</span>
                      <span>{formatCurrency(selectedBill.amountPaid)}</span>
                    </div>
                    <div
                      className={`mt-0.5 flex justify-between text-xs font-semibold ${remaining > 0 ? "text-amber-600" : "text-emerald-600"}`}
                    >
                      <span>Balance due</span>
                      <span>{formatCurrency(remaining)}</span>
                    </div>
                  </section>

                  {/* Settlement mode */}
                  <section className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <h4 className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Settlement mode
                    </h4>
                    <div className="mt-2 flex rounded-full bg-slate-100 p-1">
                      {[
                        ["SINGLE", "Single"],
                        [
                          "EQUAL",
                          canSplitSettlement
                            ? `Equal Split (${payers.length})`
                            : "Equal Split",
                        ],
                        ["CUSTOM", "Custom Share"],
                      ].map(([value, label]) => {
                        const active = settlementMode === value;
                        const disabled =
                          value !== "SINGLE" && !canSplitSettlement;
                        return (
                          <button
                            key={value}
                            className={`flex-1 rounded-full px-3 py-2 text-xs font-semibold transition ${active ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-400 hover:text-slate-600"} ${disabled ? "cursor-not-allowed opacity-40" : ""}`}
                            disabled={disabled || !isEditable}
                            onClick={() => handleSelectSettlementMode(value)}
                            type="button"
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>

                    {payers.length === 0 ? (
                      <p className="mt-3 text-xs text-slate-400">
                        Add a payer below to assign items and split the bill.
                      </p>
                    ) : settlementMode === "SINGLE" ? (
                      <>
                        <p className="mt-3 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          Who pays the entire bill?
                        </p>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          {payers.map((payer) => {
                            const active = settlementPayerId === payer.id;
                            return (
                              <button
                                key={payer.id}
                                className={`rounded-xl border p-3 text-left transition ${active ? "border-rose-300 bg-rose-50/70 ring-1 ring-rose-200" : "border-slate-200 bg-white hover:border-slate-300"}`}
                                disabled={!isEditable || paymentSubmitting}
                                onClick={() =>
                                  handleSelectSinglePayer(payer.id)
                                }
                                type="button"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="truncate text-sm font-semibold text-slate-900">
                                    {payer.name}
                                  </span>
                                  <span className="shrink-0 text-sm font-semibold text-amber-600">
                                    {formatCurrency(selectedBill.total)}
                                  </span>
                                </div>
                                <p className="mt-1 text-[10px] text-slate-400">
                                  Pays 100%
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </>
                    ) : settlementMode === "EQUAL" ? (
                      <>
                        <p className="mt-3 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          Split equally · {formatCurrency(equalShareAmount)}{" "}
                          each
                        </p>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          {payers.map((payer) => (
                            <div
                              key={payer.id}
                              className="rounded-xl border border-slate-200 bg-white p-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-sm font-semibold text-slate-900">
                                  {payer.name}
                                </span>
                                <span className="shrink-0 text-sm font-semibold text-amber-600">
                                  {formatCurrency(payer.allocated)}
                                </span>
                              </div>
                              <p className="mt-1 text-[10px] text-slate-400">
                                Equal share
                              </p>
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                            Set each payer&apos;s share
                          </p>
                          <span
                            className={`text-[10px] font-semibold ${Math.abs(customShareRemaining) < 0.005 ? "text-emerald-600" : "text-amber-600"}`}
                          >
                            {Math.abs(customShareRemaining) < 0.005
                              ? "Fully allocated"
                              : `${formatCurrency(Math.abs(customShareRemaining))} ${customShareRemaining > 0 ? "left" : "over"}`}
                          </span>
                        </div>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          {payers.map((payer) => (
                            <label
                              className="rounded-xl border border-slate-200 bg-white p-3"
                              key={payer.id}
                            >
                              <span className="text-sm font-semibold text-slate-900">
                                {payer.name}
                              </span>
                              <input
                                className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm text-slate-900"
                                disabled={!isEditable}
                                min="0"
                                onChange={(event) =>
                                  setCustomShares((prev) => ({
                                    ...prev,
                                    [payer.id]: event.target.value,
                                  }))
                                }
                                step="0.01"
                                type="number"
                                value={customShares[payer.id] ?? ""}
                              />
                            </label>
                          ))}
                        </div>
                        <div className="mt-2 flex justify-end">
                          <button
                            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                            disabled={
                              !isEditable ||
                              paymentSubmitting ||
                              Math.abs(customShareRemaining) > 0.005
                            }
                            onClick={handleApplyCustomShares}
                            type="button"
                          >
                            Apply custom share
                          </button>
                        </div>
                      </>
                    )}

                    {payers.length > 0 && (
                      <div className="mt-3 border-t border-slate-200 pt-3">
                        <h5 className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          Balances
                        </h5>
                        <div className="mt-2 space-y-1.5">
                          {payers.map((payer) => {
                            const { paid, outstanding: payerRemaining } =
                              getPayerBalance(selectedBill, payer);
                            return (
                              <div
                                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2"
                                key={payer.id}
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-semibold text-slate-900">
                                    {payer.name}
                                  </p>
                                  <p className="text-[10px] text-slate-400">
                                    Paid {formatCurrency(paid)}
                                  </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                  <span
                                    className={`text-xs font-bold ${payerRemaining > 0 ? "text-rose-600" : "text-emerald-600"}`}
                                  >
                                    {formatCurrency(payerRemaining)}
                                  </span>
                                  {payerRemaining > 0 && isEditable && (
                                    <button
                                      className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-600 hover:bg-emerald-100 disabled:opacity-50"
                                      disabled={paymentSubmitting}
                                      onClick={() =>
                                        selectPaymentPayer(
                                          payer.id,
                                          payerRemaining,
                                        )
                                      }
                                      type="button"
                                    >
                                      Select
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {isEditable && (
                      <form
                        className="mt-3 flex gap-2 border-t border-slate-200 pt-3"
                        onSubmit={handleAddPayers}
                      >
                        <input
                          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 placeholder:text-slate-400"
                          onChange={(e) => setNewPayerNames(e.target.value)}
                          placeholder="Add payers: Rahul, Amit…"
                          value={newPayerNames}
                        />
                        <button
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                          type="submit"
                        >
                          <UserPlus size={13} /> Add Payer
                        </button>
                      </form>
                    )}
                  </section>

                  {/* Collect payment */}
                  <section
                    className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3"
                    id="bill-payment-form"
                  >
                    <h4 className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      <Wallet size={12} />
                      Collect payment
                    </h4>
                    {!isEditable ? (
                      <p className="mt-2 text-xs font-semibold text-slate-500">
                        {selectedBill.status === "VOID"
                          ? "This tab is void. No payment can be collected."
                          : "This tab is closed. No payment can be collected."}
                      </p>
                    ) : remaining <= 0 ? (
                      <p className="mt-2 text-xs font-semibold text-emerald-600">
                        This bill is paid in full.
                      </p>
                    ) : (
                      <>
                        <div className="mt-2 space-y-2">
                          {payers.length > 0 && (
                            <label className="block">
                              <span className="mb-1 block text-[10px] font-medium text-slate-500">
                                Who is paying?
                              </span>
                              <select
                                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
                                disabled={paymentSubmitting}
                                onChange={(event) => {
                                  const payerId = event.target.value;
                                  const payer = payers.find(
                                    (entry) => entry.id === payerId,
                                  );
                                  setPayPayerId(payerId);
                                  setPayAmount(
                                    (payer
                                      ? getPayerBalance(selectedBill, payer)
                                          .outstanding
                                      : remaining
                                    ).toFixed(2),
                                  );
                                  setPaySplitCash("");
                                  setPaySplitUpi("");
                                  paymentIdempotencyKeyRef.current =
                                    newIdempotencyKey();
                                }}
                                value={payPayerId}
                              >
                                <option value="">Select payer</option>
                                {payers.map((payer) => (
                                  <option key={payer.id} value={payer.id}>
                                    {payer.name} ·{" "}
                                    {formatCurrency(
                                      getPayerBalance(selectedBill, payer)
                                        .outstanding,
                                    )}{" "}
                                    due
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                          <div className="block">
                            <span className="mb-1 block text-[10px] font-medium text-slate-500">
                              Payment method
                            </span>
                            <div className="grid grid-cols-2 gap-2">
                              {[
                                ["CASH", "Cash", Banknote],
                                ["UPI", "UPI", Smartphone],
                                ["CREDIT_CARD", "Card", CreditCard],
                                ["CASH_UPI", "Cash + UPI", Split],
                              ].map(([value, label, MethodIcon]) => (
                                <button
                                  key={value}
                                  className={`inline-flex items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-[11px] font-semibold transition ${payMethod === value ? "border-emerald-500 bg-emerald-50 text-emerald-600 shadow-sm" : "border-slate-200 bg-white text-slate-500 hover:border-emerald-300 hover:text-emerald-600"}`}
                                  onClick={() => {
                                    setPayMethod(value);
                                    setPaySplitCash("");
                                    setPaySplitUpi("");
                                    paymentIdempotencyKeyRef.current =
                                      newIdempotencyKey();
                                  }}
                                  type="button"
                                >
                                  <MethodIcon size={14} strokeWidth={2.4} />
                                  {label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        {payMethod === "CASH_UPI" ? (
                          <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            <label className="block">
                              <span className="mb-1 block text-[10px] font-medium text-slate-500">
                                Cash amount
                              </span>
                              <span className="relative block">
                                <IndianRupee
                                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                                  size={13}
                                />
                                <input
                                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-7 pr-2.5 text-xs text-slate-900"
                                  min="0"
                                  onChange={(event) => {
                                    const value = event.target.value;
                                    setPaySplitCash(value);
                                    setPaySplitUpi(
                                      round2(
                                        Math.max(
                                          0,
                                          paymentLimit - (Number(value) || 0),
                                        ),
                                      ).toFixed(2),
                                    );
                                  }}
                                  step="0.01"
                                  type="number"
                                  value={paySplitCash}
                                />
                              </span>
                            </label>
                            <label className="block">
                              <span className="mb-1 block text-[10px] font-medium text-slate-500">
                                UPI amount
                              </span>
                              <span className="relative block">
                                <IndianRupee
                                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                                  size={13}
                                />
                                <input
                                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-7 pr-2.5 text-xs text-slate-900"
                                  min="0"
                                  onChange={(event) => {
                                    const value = event.target.value;
                                    setPaySplitUpi(value);
                                    setPaySplitCash(
                                      round2(
                                        Math.max(
                                          0,
                                          paymentLimit - (Number(value) || 0),
                                        ),
                                      ).toFixed(2),
                                    );
                                  }}
                                  step="0.01"
                                  type="number"
                                  value={paySplitUpi}
                                />
                              </span>
                            </label>
                          </div>
                        ) : (
                          <label className="mt-2 block">
                            <span className="mb-1 block text-[10px] font-medium text-slate-500">
                              Amount
                            </span>
                            <span className="relative block">
                              <IndianRupee
                                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                                size={13}
                              />
                              <input
                                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-7 pr-2.5 text-xs text-slate-900"
                                disabled={paymentSubmitting}
                                max={paymentLimit}
                                min="0.01"
                                onChange={(event) => {
                                  setPayAmount(event.target.value);
                                  paymentIdempotencyKeyRef.current =
                                    newIdempotencyKey();
                                }}
                                step="0.01"
                                type="number"
                                value={payAmount}
                              />
                            </span>
                          </label>
                        )}

                        <label className="mt-2 block">
                          <span className="mb-1 block text-[10px] font-medium text-slate-500">
                            Reference (optional)
                          </span>
                          <input
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 placeholder:text-slate-400"
                            disabled={paymentSubmitting}
                            onChange={(event) => {
                              setPayRef(event.target.value);
                              paymentIdempotencyKeyRef.current =
                                newIdempotencyKey();
                            }}
                            placeholder="UPI / receipt reference"
                            value={payRef}
                          />
                        </label>

                        {collectBlocked && (
                          <p className="mt-2 text-[10px] font-semibold text-amber-600">
                            Assign every bill item to a payer before collecting
                            payment.
                          </p>
                        )}

                        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                          <div>
                            <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                              Balance due
                            </p>
                            <p className="text-sm font-bold text-slate-900">
                              {formatCurrency(paymentLimit)}
                            </p>
                          </div>
                          <button
                            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:brightness-110 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50"
                            disabled={
                              paymentSubmitting ||
                              collectBlocked ||
                              (payers.length > 0 && !payPayerId) ||
                              (payMethod === "CASH_UPI"
                                ? !paySplitCash && !paySplitUpi
                                : !payAmount)
                            }
                            onClick={handleCollectPayment}
                            type="button"
                          >
                            {paymentSubmitting ? (
                              <>
                                <Loader2 className="animate-spin" size={14} />
                                Processing…
                              </>
                            ) : (
                              <>
                                <HandCoins size={14} strokeWidth={2.5} />
                                Collect payment
                              </>
                            )}
                          </button>
                        </div>
                      </>
                    )}
                  </section>
                </div>

                {/* Payment history */}
                <section className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <h4 className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Payment history
                  </h4>
                  {payments.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-400">
                      No payments recorded yet.
                    </p>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {payments.map((payment) => (
                        <div
                          key={payment.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-slate-900">
                                {formatCurrency(payment.amount)}
                              </span>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${lightMethodBadgeClass(payment.method)}`}
                              >
                                {PAYMENT_METHOD_LABELS[payment.method] ||
                                  payment.method}
                              </span>
                              {payment.billPayer && (
                                <span className="text-slate-500">
                                  by {payment.billPayer.name}
                                </span>
                              )}
                              {payment.reference && (
                                <span className="text-slate-400">
                                  Ref: {payment.reference}
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-[10px] text-slate-400">
                              {formatDateTime(payment.createdAt)} · Received by{" "}
                              {payment.receivedBy?.name}
                            </p>
                            {payment.reversalReason && (
                              <p className="mt-1 text-[10px] text-rose-600">
                                Reversed: {payment.reversalReason}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${lightStatusBadgeClass(payment.status)}`}
                            >
                              {payment.status}
                            </span>
                            {isAdminRole(user?.role) &&
                              payment.status === "SUCCEEDED" && (
                                <button
                                  className="inline-flex items-center gap-1 rounded-full border border-rose-200 px-2.5 py-1 text-[10px] font-semibold text-rose-600 hover:bg-rose-50"
                                  onClick={() =>
                                    handleReversePayment(payment.id)
                                  }
                                  type="button"
                                >
                                  <RotateCcw size={12} /> Reverse
                                </button>
                              )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add Item Modal */}
      {addItemOpen && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4">
          <form
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-2xl"
            onSubmit={handleAddItem}
          >
            <h3 className="text-base font-bold text-slate-900">
              Add Items to Tab
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                className={`rounded-full px-3 py-2 text-xs font-semibold transition ${addType === "PRODUCT" ? "bg-emerald-500 text-white shadow-sm" : "border border-slate-200 text-slate-500 hover:border-slate-300"}`}
                onClick={() => setAddType("PRODUCT")}
                type="button"
              >
                Food / Menu Item
              </button>
              <button
                className={`rounded-full px-3 py-2 text-xs font-semibold transition ${addType === "ADJUSTMENT" ? "bg-emerald-500 text-white shadow-sm" : "border border-slate-200 text-slate-500 hover:border-slate-300"}`}
                onClick={() => setAddType("ADJUSTMENT")}
                type="button"
              >
                Charge / Adjustment
              </button>
            </div>
            {addType === "PRODUCT" ? (
              <div className="flex gap-2">
                <select
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900"
                  onChange={(e) => setAddProductId(e.target.value)}
                  value={addProductId}
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatCurrency(p.price)})
                    </option>
                  ))}
                </select>
                <input
                  className="w-20 shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900"
                  min="1"
                  onChange={(e) => setAddQty(e.target.value)}
                  type="number"
                  value={addQty}
                />
              </div>
            ) : (
              <div className="space-y-3">
                <input
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400"
                  onChange={(e) => setAdjDesc(e.target.value)}
                  placeholder="Description (e.g. Discount or Cue damage)"
                  required
                  value={adjDesc}
                />
                <input
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400"
                  onChange={(e) => setAdjPrice(e.target.value)}
                  placeholder="Amount (negative for discount)"
                  required
                  step="0.01"
                  type="number"
                  value={adjPrice}
                />
              </div>
            )}
            <select
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900"
              onChange={(e) => setAddItemPayerId(e.target.value)}
              value={addItemPayerId}
            >
              <option value="">Assign later</option>
              {payers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                className="rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100"
                onClick={() => setAddItemOpen(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="rounded-full bg-emerald-500 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-600"
                type="submit"
              >
                Add Item
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Close Tab Modal */}
      {closeModalOpen && selectedBill && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4">
          <form
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-2xl"
            onSubmit={handleCloseTab}
          >
            <h3 className="text-base font-bold text-slate-900">
              Close Tab · {selectedBill.billNumber}
            </h3>
            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Items</span>
                <span className="text-slate-900">{items.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total Sales</span>
                <span className="text-slate-900">
                  {formatCurrency(selectedBill.total)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total Paid</span>
                <span className="text-emerald-600">
                  {formatCurrency(selectedBill.amountPaid)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Outstanding</span>
                <span
                  className={
                    remaining > 0 ? "text-rose-600" : "text-emerald-600"
                  }
                >
                  {formatCurrency(remaining)}
                </span>
              </div>
            </div>
            {remaining > 0.01 && (
              <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-700">
                <p>
                  Outstanding balance remains. Collect payment first, or an
                  administrator can authorize a write-off reason below:
                </p>
                {isAdminRole(user?.role) && (
                  <input
                    className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm text-slate-900"
                    minLength={3}
                    onChange={(e) => setWriteOffReason(e.target.value)}
                    placeholder="Admin write-off reason (min 3 chars)"
                    required
                    value={writeOffReason}
                  />
                )}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                className="rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100"
                onClick={() => setCloseModalOpen(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="rounded-full bg-emerald-500 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={
                  remaining > 0.01 &&
                  isAdminRole(user?.role) &&
                  writeOffReason.trim().length < 3
                }
                type="submit"
              >
                Confirm Close Tab
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
