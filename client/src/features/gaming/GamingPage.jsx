import {
  Banknote,
  CalendarClock,
  CreditCard,
  Gamepad2,
  HandCoins,
  History,
  IndianRupee,
  Loader2,
  Minus,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Smartphone,
  Split,
  Hamburger,
  ReceiptText,
  ShoppingBasket,
  UserPlus,
  Wallet,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import { memo, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ToastBridge, toast } from "../../lib/toast";
import poolIcon from "../../assets/pool.png";
import playStationIcon from "../../assets/play_station.png";
import snookerIcon from "../../assets/snooker.png";
import { useAuth } from "../auth/AuthContext";
import { api, getErrorMessage } from "../auth/api";
import {
  estimateSessionCharge,
  formatCurrency,
  formatDateTime,
  newIdempotencyKey,
} from "../../lib/format";
import { isAdminRole } from "../../lib/permissions";
import { useVisibleNowMs } from "../../hooks/useVisibleNowMs";

const FILTERS = [
  ["ALL", "All Floor"],
  ["SNOOKER", "Snooker"],
  ["POOL", "Pool"],
  ["PLAYSTATION", "PlayStation"],
];

const STATUS_FILTERS = [
  ["ALL", "All"],
  ["AVAILABLE", "Available"],
  ["PLAYING", "Playing"],
  ["RESERVED", "Reserved"],
  ["MAINTENANCE", "Maintenance"],
  ["INACTIVE", "Inactive"],
];

const GAME_TYPE_INFO = {
  SNOOKER: {
    label: "Snooker",
    hint: "Billed by table time. Add 2 players for singles or 4 for doubles (2 per side).",
  },
  POOL: {
    label: "Pool",
    hint: "Billed by table time. Usually 2 players (singles) or 4 (2 per side).",
  },
  PLAYSTATION: {
    label: "PlayStation",
    hint: "Billed by console time. Add the players sharing the console.",
  },
};

function getResourceDisplayName(name) {
  const displayNames = {
    "PS5 Station 1": "PS 5 -1",
    "PS5 Station 2": "PS 5 - 2",
  };
  return displayNames[name] || name;
}

function formatSessionClock(startedAt, nowMs) {
  const elapsedSeconds = Math.max(
    0,
    Math.floor((nowMs - new Date(startedAt).getTime()) / 1000),
  );
  const hours = Math.floor(elapsedSeconds / 3600);
  const minutes = Math.floor((elapsedSeconds % 3600) / 60);
  const seconds = elapsedSeconds % 60;
  return [hours, minutes, seconds]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

function getRemainingSeconds(session, nowMs) {
  const allotted = Number(session.allottedMinutesSnapshot || 0);
  if (!allotted) return null;
  const elapsedSeconds = Math.max(
    0,
    Math.floor((nowMs - new Date(session.startedAt).getTime()) / 1000),
  );
  return allotted * 60 - elapsedSeconds;
}

function formatCountdown(totalSeconds) {
  const abs = Math.abs(totalSeconds);
  const hours = Math.floor(abs / 3600);
  const minutes = Math.floor((abs % 3600) / 60);
  const seconds = abs % 60;
  const core = (hours > 0 ? [hours, minutes, seconds] : [minutes, seconds])
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
  return totalSeconds < 0 ? `+${core}` : core;
}

const SessionLiveValues = memo(function SessionLiveValues({
  session,
  overtimeRoundingMinutes,
  foodAddonTotal,
}) {
  const nowMs = useVisibleNowMs();
  const remainingSeconds = getRemainingSeconds(session, nowMs);
  const isOvertime = remainingSeconds !== null && remainingSeconds <= 0;
  const maxPlayers = session.maxPlayersSnapshot
    ? Number(session.maxPlayersSnapshot)
    : null;
  const playerCount = session.players?.length || 0;
  const extraPlayersCount = maxPlayers
    ? Math.max(0, playerCount - maxPlayers)
    : 0;
  const extraPlayerRate =
    Number(session.extraPlayerChargeSnapshot || 0) > 0
      ? Number(session.extraPlayerChargeSnapshot)
      : 50;
  const extraPlayerFee = extraPlayersCount * extraPlayerRate;
  return (
    <>
      <div
        className={`mt-2 flex items-center justify-between rounded-md px-2.5 py-2 ${
          isOvertime ? "bg-rose-500/20" : "bg-emerald-500/10"
        }`}
      >
        <span
          className={`text-[10px] font-bold uppercase tracking-wide ${
            isOvertime ? "text-rose-300" : "text-emerald-300"
          }`}
        >
          {isOvertime ? "◷ Overtime" : "◷ Time left"}
        </span>
        <span
          className={`font-mono text-sm font-bold tracking-wide ${
            isOvertime ? "text-rose-200" : "text-emerald-200"
          }`}
        >
          {remainingSeconds === null
            ? formatSessionClock(session.startedAt, nowMs)
            : formatCountdown(remainingSeconds)}
        </span>
      </div>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
            Current charge
          </p>
          <p className="mt-0.5 text-[10px] text-slate-500">
            {session.packageNameSnapshot || "Standard Rate"}
          </p>
          {extraPlayersCount > 0 && (
            <p className="mt-0.5 text-[10px] font-semibold text-amber-300">
              +{extraPlayersCount} extra{" "}
              {extraPlayersCount === 1 ? "player" : "players"} (
              {formatCurrency(extraPlayerFee)})
            </p>
          )}
        </div>
        <div className="text-right">
          <p className="text-lg font-bold text-emerald-300">
            {formatCurrency(
              estimateSessionCharge(session, nowMs, overtimeRoundingMinutes),
            )}
          </p>
          {foodAddonTotal > 0 && (
            <p className="text-[10px] font-semibold text-amber-400">
              (Food: {formatCurrency(foodAddonTotal)})
            </p>
          )}
        </div>
      </div>
    </>
  );
});

function round2(value) {
  return Math.round(Number(value) * 100) / 100;
}

function deriveSettlementMode(bill) {
  const payers = bill?.payers || [];
  const items = bill?.items || [];
  if (payers.length < 2 || !items.length) {
    return { mode: "SINGLE", payerId: payers[0]?.id || "" };
  }
  let singlePayerId = null;
  let singleOk = true;
  let equalOk = true;
  for (const item of items) {
    const shares = item.payerShares || [];
    if (item.billPayerId && shares.length === 0) {
      if (singlePayerId && singlePayerId !== item.billPayerId) singleOk = false;
      singlePayerId = item.billPayerId;
      equalOk = false;
    } else if (shares.length > 1) {
      singleOk = false;
      if (shares.length !== payers.length) {
        equalOk = false;
      } else {
        const amounts = shares.map((share) => Number(share.amount));
        if (Math.max(...amounts) - Math.min(...amounts) > 0.011) {
          equalOk = false;
        }
      }
    } else {
      singleOk = false;
      equalOk = false;
    }
  }
  if (singleOk && singlePayerId) {
    return { mode: "SINGLE", payerId: singlePayerId };
  }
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

function getPayerRemaining(bill, payerId) {
  const payer = bill.payers.find((entry) => entry.id === payerId);
  if (!payer) return 0;
  const paid = bill.payments
    .filter(
      (payment) =>
        payment.status === "SUCCEEDED" && payment.billPayerId === payerId,
    )
    .reduce((sum, payment) => sum + Number(payment.amount), 0);
  return Math.max(0, Number(payer.allocated) - paid);
}

function getBillItemTypeLabel(item) {
  if (item.type === "GAMING") return "Gaming";
  if (item.type === "ADJUSTMENT") return "Adjustment";
  const categoryType = item.product?.category?.type;
  if (categoryType === "FOOD" || categoryType === "SNACK") return "Food & Snacks";
  if (categoryType === "BEVERAGE") return "Beverage";
  if (categoryType === "CIGARETTE") return "Cigarette";
  return item.product?.category?.name || "Product";
}

export default function GamingPage() {
  const { user } = useAuth();
  const [resources, setResources] = useState([]);
  const [packages, setPackages] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [openTabs, setOpenTabs] = useState([]);
  const [settings, setSettings] = useState({ overtimeRoundingMinutes: 15 });
  const [filter, setFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [overtimeSessionIds, setOvertimeSessionIds] = useState(
    () => new Set(),
  );

  const [startModalOpen, setStartModalOpen] = useState(false);
  const [selectedResource, setSelectedResource] = useState(null);
  const [gameType, setGameType] = useState("SNOOKER");
  const [packageId, setPackageId] = useState("");
  const [targetBillId, setTargetBillId] = useState("");
  const [tabName, setTabName] = useState("");
  const [currentGameTitle, setCurrentGameTitle] = useState("");
  const [players, setPlayers] = useState([]);
  const [playerInput, setPlayerInput] = useState("");
  const [notes, setNotes] = useState("");

  const [endingSession, setEndingSession] = useState(null);
  const [finalizedBill, setFinalizedBill] = useState(null);
  const [settlementMode, setSettlementMode] = useState("SINGLE");
  const [settlementPayerId, setSettlementPayerId] = useState("");
  const [customShares, setCustomShares] = useState({});
  const [paymentPayerId, setPaymentPayerId] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [paymentReference, setPaymentReference] = useState("");
  const [splitCash, setSplitCash] = useState("");
  const [splitUpi, setSplitUpi] = useState("");

  const [switchModal, setSwitchModal] = useState(null);
  const [nextGameTitle, setNextGameTitle] = useState("");
  const [switchOverride, setSwitchOverride] = useState(false);

  const [chargeModal, setChargeModal] = useState(null);
  const [damageAmount, setDamageAmount] = useState("");
  const [damageReason, setDamageReason] = useState("");
  const [addPlayerSession, setAddPlayerSession] = useState(null);
  const [newPlayerName, setNewPlayerName] = useState("");
  const [newPlayerTeam, setNewPlayerTeam] = useState("");
  const [resourceEditor, setResourceEditor] = useState(null);
  const [reservationEditor, setReservationEditor] = useState(null);
  const [reservationFields, setReservationFields] = useState({
    customerName: "",
    reservedFor: "",
    durationMinutes: 60,
    notes: "",
  });
  const [reservationForStart, setReservationForStart] = useState(null);
  const [maintenanceEditor, setMaintenanceEditor] = useState(null);
  const [maintenanceReason, setMaintenanceReason] = useState("");
  const [historyResource, setHistoryResource] = useState(null);
  const [resourceHistory, setResourceHistory] = useState(null);
  const [foodSession, setFoodSession] = useState(null);
  const [foodProducts, setFoodProducts] = useState([]);
  const [foodCategories, setFoodCategories] = useState([]);
  const [foodCategoryId, setFoodCategoryId] = useState("ALL");
  const [foodCart, setFoodCart] = useState({});
  const [foodSearch, setFoodSearch] = useState("");
  const [foodLoading, setFoodLoading] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [resRes, pkgRes, sessRes, billsRes, setRes] = await Promise.all([
        api.get("/gaming/resources"),
        api.get("/gaming/packages"),
        api.get("/gaming/sessions"),
        api.get("/bills"),
        api.get("/settings"),
      ]);
      setResources(resRes.data.resources);
      setPackages(pkgRes.data.packages);
      setSessions(sessRes.data.sessions);
      setOpenTabs(
        billsRes.data.bills.filter((b) => b.status !== "VOID" && !b.closedAt),
      );
      setSettings(setRes.data.settings);
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(loadData);
    const refreshVisibleData = () => {
      if (document.visibilityState === "visible") loadData();
    };
    const refreshTimer = setInterval(refreshVisibleData, 30000);
    document.addEventListener("visibilitychange", refreshVisibleData);
    return () => {
      clearInterval(refreshTimer);
      document.removeEventListener("visibilitychange", refreshVisibleData);
    };
  }, [loadData]);

  useEffect(() => {
    function tick() {
      const nowMs = Date.now();
      const next = new Set();
      for (const session of sessions) {
        if (session.status !== "ACTIVE") continue;
        const remaining = getRemainingSeconds(session, nowMs);
        if (remaining !== null && remaining <= 0) next.add(session.id);
      }
      setOvertimeSessionIds((prev) => {
        if (prev.size === next.size && [...next].every((id) => prev.has(id))) {
          return prev;
        }
        return next;
      });
    }
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [sessions]);

  useEffect(() => {
    if (!foodSession && !endingSession && !finalizedBill) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [foodSession, endingSession, finalizedBill]);

  const activeSessions = sessions.filter((s) => s.status === "ACTIVE");

  function openStartModal(resource, reservation = null) {
    const type = resource.gameType;
    const typePackages = packages.filter(
      (p) => p.gameType === type && p.isActive,
    );
    setSelectedResource(resource);
    setGameType(type);
    setPackageId(typePackages[0]?.id || "");
    setTargetBillId("");
    setTabName(reservation?.customerName || "");
    setReservationForStart(reservation);
    setCurrentGameTitle("");
    setNotes("");
    setPlayers([]);
    setPlayerInput("");
    setError("");
    setStartModalOpen(true);
  }

  function addPlayerFromInput() {
    const name = playerInput.trim();
    if (!name) return;
    const duplicate = players.some(
      (p) => p.displayName.trim().toLowerCase() === name.toLowerCase(),
    );
    if (!duplicate) {
      setPlayers((prev) => [
        ...prev,
        { displayName: name, teamName: "", isResponsibleForCharge: false },
      ]);
    }
    setPlayerInput("");
  }

  function removePlayer(index) {
    setPlayers((prev) => prev.filter((_, idx) => idx !== index));
  }

  const gamePackages = packages.filter(
    (p) => p.gameType === gameType && p.isActive,
  );
  const selectedPkg = gamePackages.find((p) => p.id === packageId) || null;
  const validPlayers = players.filter((p) => p.displayName.trim());
  const eligibleTabs = openTabs.filter((bill) => {
    if (
      bill.tableId ||
      bill.source === "QR_ORDER" ||
      bill.source === "COUNTER_SALE"
    ) {
      return false;
    }
    const billSessions = [
      ...(bill.sessions || []),
      ...(bill.gamingSession ? [bill.gamingSession] : []),
      ...sessions.filter((session) => session.billId === bill.id),
    ];
    return billSessions.some((session) => session.gameType === gameType);
  });
  const extraPlayerLimit = selectedPkg?.maxPlayers || null;
  const extraPlayerCount = extraPlayerLimit
    ? Math.max(0, validPlayers.length - extraPlayerLimit)
    : 0;
  const extraPlayerRate =
    Number(selectedPkg?.extraPlayerCharge || 0) > 0
      ? Number(selectedPkg.extraPlayerCharge)
      : 50;
  const extraPlayerCharge = extraPlayerCount * extraPlayerRate;

  async function handleStartSession(event) {
    event.preventDefault();
    if (!validPlayers.length) {
      setError("Enter at least one player name.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await api.post("/gaming/sessions", {
        gameType,
        resourceId: selectedResource?.id,
        resourceLabel: selectedResource?.name,
        reservationId: reservationForStart?.id || null,
        packageId,
        billId: targetBillId || null,
        tabName: tabName.trim() || null,
        playerGroup: tabName.trim() || null,
        currentGameTitle: currentGameTitle.trim() || null,
        notes: notes.trim() || null,
        players: validPlayers,
      });
      setStartModalOpen(false);
      toast.success(
        `Started ${selectedPkg?.name || gameType} on ${getResourceDisplayName(selectedResource?.name || "")}.`,
      );
      await loadData();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function openEndModal(session) {
    if (submitting) return;
    setEndingSession(session);
    setFinalizedBill(null);
    setSettlementMode("SINGLE");
    setSettlementPayerId("");
    setCustomShares({});
    setPaymentPayerId("");
    setPaymentAmount("");
    setPaymentMethod("CASH");
    setPaymentReference("");
    setSplitCash("");
    setSplitUpi("");
    setError("");
    setSubmitting(true);
    try {
      const responsiblePlayerIds = session.players
        .filter((player) => player.isResponsibleForCharge)
        .map((player) => player.id);
      const { data } = await api.post(`/gaming/sessions/${session.id}/end`, {
        responsiblePlayerIds,
        extraChargeAmount: 0,
        extraChargeReason: null,
      });
      setEndingSession(null);
      if (!data.bill)
        throw new Error(
          "The session ended, but the final bill was not returned.",
        );
      setFinalizedBill(data.bill);
      const derived = deriveSettlementMode(data.bill);
      setSettlementMode(derived.mode);
      setSettlementPayerId(derived.payerId);
      setCustomShares(buildAllocationMap(data.bill));
      const firstPayer = data.bill.payers.find(
        (payer) => getPayerRemaining(data.bill, payer.id) > 0,
      );
      setPaymentPayerId(firstPayer?.id || "");
      setPaymentAmount(
        firstPayer
          ? getPayerRemaining(data.bill, firstPayer.id).toFixed(2)
          : Math.max(
              0,
              Number(data.bill.total) - Number(data.bill.amountPaid),
            ).toFixed(2),
      );
      setPaymentReference("");
      toast.success(
        `Session ended. Bill ${data.bill.billNumber} is ready for payment.`,
      );
      await loadData();
    } catch (requestError) {
      setEndingSession(null);
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  function syncPaymentDefaults(bill) {
    const currentPayer = bill.payers.find(
      (payer) => payer.id === paymentPayerId,
    );
    const nextPayer =
      currentPayer && getPayerRemaining(bill, currentPayer.id) > 0
        ? currentPayer
        : bill.payers.find(
            (payer) => getPayerRemaining(bill, payer.id) > 0,
          );
    setPaymentPayerId(nextPayer?.id || "");
    setPaymentAmount(
      nextPayer ? getPayerRemaining(bill, nextPayer.id).toFixed(2) : "",
    );
  }

  async function applySettlement(payload) {
    if (!finalizedBill || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const { data } = await api.put(
        `/bills/${finalizedBill.id}/settlement`,
        payload,
      );
      setFinalizedBill(data.bill);
      const derived = deriveSettlementMode(data.bill);
      setSettlementMode(derived.mode);
      setSettlementPayerId(derived.payerId);
      setCustomShares(buildAllocationMap(data.bill));
      syncPaymentDefaults(data.bill);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  function handleSelectSettlementMode(mode) {
    if (!finalizedBill) return;
    if (mode === "EQUAL") {
      if (finalizedBill.payers.length < 2) return;
      applySettlement({
        mode: "EQUAL",
        splitPayerIds: finalizedBill.payers.map((payer) => payer.id),
      });
      return;
    }
    if (mode === "CUSTOM") {
      setCustomShares(buildAllocationMap(finalizedBill));
    }
    setSettlementMode(mode);
  }

  function handleSelectSinglePayer(payerId) {
    setSettlementPayerId(payerId);
    applySettlement({ mode: "SINGLE", billPayerId: payerId });
  }

  function handleApplyCustomShares() {
    if (!finalizedBill) return;
    const total = round2(
      finalizedBill.payers.reduce(
        (sum, payer) => sum + Number(customShares[payer.id] || 0),
        0,
      ),
    );
    if (Math.abs(total - Number(finalizedBill.total)) > 0.001) {
      setError(
        `Custom shares must add up to the grand total of ${formatCurrency(finalizedBill.total)}.`,
      );
      return;
    }
    applySettlement({
      mode: "CUSTOM",
      customShares: finalizedBill.payers.map((payer) => ({
        billPayerId: payer.id,
        amount: Number(customShares[payer.id] || 0),
      })),
    });
  }

  async function collectSessionPayment() {
    if (!finalizedBill) return;
    const due = Math.max(
      0,
      Number(finalizedBill.total) - Number(finalizedBill.amountPaid),
    );
    const limit = paymentPayerId
      ? getPayerRemaining(finalizedBill, paymentPayerId)
      : due;
    if (finalizedBill.payers.length && !paymentPayerId) {
      setError("Select who is paying.");
      return;
    }
    if (
      finalizedBill.items.some(
        (item) => !item.billPayerId && !(item.payerShares || []).length,
      )
    ) {
      setError("Assign every bill item to a payer before collecting payment.");
      return;
    }

    let payments;
    if (paymentMethod === "CASH_UPI") {
      const cash = round2(Number(splitCash) || 0);
      const upi = round2(Number(splitUpi) || 0);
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
      if (upi > 0) {
        payments.push({
          method: "UPI",
          amount: upi,
          reference: paymentReference.trim() || null,
        });
      }
    } else {
      const amount = round2(paymentAmount);
      if (!amount || amount <= 0 || amount > limit + 0.001) {
        setError(`Enter a payment between ₹0.01 and ${formatCurrency(limit)}.`);
        return;
      }
      payments = [
        {
          method: paymentMethod,
          amount,
          reference: paymentReference.trim() || null,
        },
      ];
    }

    setSubmitting(true);
    setError("");
    try {
      const { data } = await api.post(
        `/bills/${finalizedBill.id}/payments${payments.length > 1 ? "/split" : ""}`,
        payments.length > 1
          ? {
              billPayerId: paymentPayerId || null,
              idempotencyKey: newIdempotencyKey(),
              payments,
            }
          : {
              ...payments[0],
              billPayerId: paymentPayerId || null,
              idempotencyKey: newIdempotencyKey(),
            },
      );
      const updatedBill = data.bill;
      const collectedTotal = round2(
        payments.reduce((sum, payment) => sum + payment.amount, 0),
      );
      setFinalizedBill(updatedBill);
      toast.success(
        `Collected ${formatCurrency(collectedTotal)} on ${updatedBill.billNumber}.`,
      );
      setSplitCash("");
      setSplitUpi("");
      if (updatedBill.status === "PAID") {
        setFinalizedBill(null);
        await loadData();
      } else {
        const payerRemaining = paymentPayerId
          ? getPayerRemaining(updatedBill, paymentPayerId)
          : 0;
        setPaymentAmount(payerRemaining > 0 ? payerRemaining.toFixed(2) : "");
        await loadData();
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  // Keep the settled bill unpaid so the group can pay later; it now shows up
  // on the Invoices & Billing page for collection.
  function payLaterSessionBill() {
    if (!finalizedBill) return;
    const billNumber = finalizedBill.billNumber;
    setFinalizedBill(null);
    setError("");
    toast.info(
      `Bill ${billNumber} saved as unpaid. Collect it later from Invoices & Billing.`,
    );
  }

  async function handleSwitchGame(event) {
    event.preventDefault();
    if (!switchModal) return;
    setSubmitting(true);
    setError("");
    try {
      await api.post(`/gaming/sessions/${switchModal.id}/switch-game`, {
        gameTitle: nextGameTitle.trim(),
        adminOverride: switchOverride,
      });
      setSwitchModal(null);
      setNextGameTitle("");
      setSwitchOverride(false);
      toast.success("PlayStation game switch recorded.");
      await loadData();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddExtraCharge(event) {
    event.preventDefault();
    if (!chargeModal) return;
    setSubmitting(true);
    setError("");
    try {
      await api.post(`/gaming/sessions/${chargeModal.id}/extra-charge`, {
        amount: Number(damageAmount),
        reason: damageReason.trim(),
      });
      setChargeModal(null);
      setDamageAmount("");
      setDamageReason("");
      toast.success("Additional charge recorded on active session.");
      await loadData();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddPlayerToSession(event) {
    event.preventDefault();
    if (!addPlayerSession || !newPlayerName.trim()) return;
    setSubmitting(true);
    setError("");
    try {
      await api.post(`/gaming/sessions/${addPlayerSession.id}/players`, {
        displayName: newPlayerName.trim(),
        teamName: newPlayerTeam.trim() || undefined,
        isResponsibleForCharge: false,
      });
      const addedName = newPlayerName.trim();
      setAddPlayerSession(null);
      setNewPlayerName("");
      setNewPlayerTeam("");
      toast.success(`Added ${addedName} to active session.`);
      await loadData();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelSession(sessionId) {
    if (!window.confirm("Cancel this active gaming session without billing?"))
      return;
    setError("");
    try {
      await api.post(`/gaming/sessions/${sessionId}/cancel`, {});
      toast.success("Gaming session cancelled.");
      await loadData();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function handleSaveResource(event) {
    event.preventDefault();
    if (!resourceEditor) return;
    setSubmitting(true);
    setError("");
    try {
      const body = {
        name: resourceEditor.name.trim(),
        gameType: resourceEditor.gameType,
        displayOrder: Number(resourceEditor.displayOrder || 0),
        isActive: Boolean(resourceEditor.isActive),
      };
      if (resourceEditor.id) {
        await api.patch(`/gaming/resources/${resourceEditor.id}`, body);
        toast.success("Gaming resource updated.");
      } else {
        await api.post("/gaming/resources", body);
        toast.success("Gaming resource added.");
      }
      setResourceEditor(null);
      await loadData();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateReservation(event) {
    event.preventDefault();
    if (!reservationEditor) return;
    setSubmitting(true);
    setError("");
    try {
      await api.post(`/gaming/resources/${reservationEditor.id}/reservations`, {
        ...reservationFields,
        reservedFor: new Date(
          `${reservationFields.reservedFor}:00+05:30`,
        ).toISOString(),
        durationMinutes: Number(reservationFields.durationMinutes),
      });
      setReservationEditor(null);
      toast.success(
        `Reserved ${getResourceDisplayName(reservationEditor.name)} for ${reservationFields.customerName}.`,
      );
      await loadData();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelReservation(reservation) {
    if (
      !window.confirm(`Cancel the reservation for ${reservation.customerName}?`)
    )
      return;
    setError("");
    try {
      await api.post(`/gaming/reservations/${reservation.id}/cancel`, {});
      toast.success("Reservation cancelled.");
      await loadData();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function handleStartMaintenance(event) {
    event.preventDefault();
    if (!maintenanceEditor) return;
    setSubmitting(true);
    setError("");
    try {
      await api.post(`/gaming/resources/${maintenanceEditor.id}/maintenance`, {
        reason: maintenanceReason.trim(),
      });
      setMaintenanceEditor(null);
      setMaintenanceReason("");
      toast.success(`${maintenanceEditor.name} moved to maintenance.`);
      await loadData();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRestoreResource(resource) {
    setError("");
    try {
      await api.post(
        `/gaming/resources/${resource.id}/maintenance/restore`,
        {},
      );
      toast.success(
        `${getResourceDisplayName(resource.name)} is available again.`,
      );
      await loadData();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function showResourceHistory(resource) {
    setHistoryResource(resource);
    setResourceHistory(null);
    setError("");
    try {
      const { data } = await api.get(
        `/gaming/resources/${resource.id}/history`,
      );
      setResourceHistory(data.history);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
      setHistoryResource(null);
    }
  }

  async function openFoodPicker(session) {
    setFoodSession(session);
    setFoodCart({});
    setFoodCategoryId("ALL");
    setFoodSearch("");
    setFoodLoading(true);
    setError("");
    try {
      const [productsRes, categoriesRes] = await Promise.all([
        api.get("/catalog/products?active=true"),
        api.get("/catalog/categories?active=true"),
      ]);
      setFoodProducts(
        productsRes.data.products.filter(
          (product) => product.counterOrderEnabled,
        ),
      );
      setFoodCategories(categoriesRes.data.categories);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
      setFoodSession(null);
    } finally {
      setFoodLoading(false);
    }
  }

  async function handleAddFoodToTab(event) {
    event.preventDefault();
    const bill = foodSession?.tab || foodSession?.bill;
    const items = Object.entries(foodCart)
      .filter(([, quantity]) => quantity > 0)
      .map(([productId, quantity]) => ({ productId, quantity }));
    if (!bill?.id || !items.length) return;
    setSubmitting(true);
    setError("");
    try {
      await api.post(`/bills/${bill.id}/items/bulk`, { items });
      setFoodSession(null);
      setFoodCart({});
      toast.success(
        `Added ${items.length} product${items.length === 1 ? "" : "s"} to tab ${bill.billNumber}.`,
      );
      await loadData();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  const activeByResource = new Map(
    activeSessions
      .filter((session) => session.resourceId)
      .map((session) => [session.resourceId, session]),
  );
  const getResourceStatus = (resource) => {
    if (activeByResource.has(resource.id)) return "PLAYING";
    if (resource.status) return resource.status;
    if (!resource.isActive) return "INACTIVE";
    return "AVAILABLE";
  };
  const filteredResources = resources.filter(
    (resource) =>
      (filter === "ALL" || resource.gameType === filter) &&
      (statusFilter === "ALL" || getResourceStatus(resource) === statusFilter),
  );
  const finalizedBillDue = finalizedBill
    ? Math.max(
        0,
        Number(finalizedBill.total) - Number(finalizedBill.amountPaid),
      )
    : 0;
  const finalizedBillHasUnassignedItems = Boolean(
    finalizedBill?.items.some(
      (item) => !item.billPayerId && !(item.payerShares || []).length,
    ),
  );
  const finalizedGameItems =
    finalizedBill?.items.filter((item) => item.type === "GAMING") || [];
  const finalizedFoodItems =
    finalizedBill?.items.filter((item) => item.type === "PRODUCT") || [];
  const finalizedOtherItems =
    finalizedBill?.items.filter((item) => item.type === "ADJUSTMENT") || [];
  const finalizedPayers = finalizedBill?.payers || [];
  const canSplitSettlement = finalizedPayers.length > 1;
  const paymentLimit = finalizedBill
    ? paymentPayerId
      ? getPayerRemaining(finalizedBill, paymentPayerId)
      : finalizedBillDue
    : 0;
  const customShareTotal = round2(
    finalizedPayers.reduce(
      (sum, payer) => sum + Number(customShares[payer.id] || 0),
      0,
    ),
  );
  const customShareRemaining = finalizedBill
    ? round2(Number(finalizedBill.total) - customShareTotal)
    : 0;
  const equalShareAmount =
    finalizedBill && canSplitSettlement
      ? round2(Number(finalizedBill.total) / finalizedPayers.length)
      : 0;
  const renderFinalBillItem = (item) => (
    <div
      key={item.id}
      className="flex items-center justify-between gap-3 border-b border-slate-200 py-2 last:border-b-0"
    >
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold text-slate-900 sm:text-sm">
          {item.description}
        </p>
        <p className="text-[10px] text-slate-400">
          {getBillItemTypeLabel(item)} · {Number(item.quantity)} ×{" "}
          {formatCurrency(item.unitPrice)}
        </p>
      </div>
      <span className="shrink-0 text-right text-xs font-bold text-slate-900">
        {formatCurrency(item.lineTotal)}
      </span>
    </div>
  );
  const visibleFoodProducts = foodProducts.filter(
    (product) =>
      (foodCategoryId === "ALL" || product.categoryId === foodCategoryId) &&
      product.name.toLowerCase().includes(foodSearch.trim().toLowerCase()),
  );
  const foodOrderSubtotal = Object.entries(foodCart).reduce(
    (subtotal, [productId, quantity]) => {
      const product = foodProducts.find((entry) => entry.id === productId);
      return subtotal + Number(product?.price || 0) * quantity;
    },
    0,
  );

  return (
    <div className="space-y-7">
      <header className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <p className="text-sm font-semibold text-emerald-400">
            {new Intl.DateTimeFormat("en-IN", {
              dateStyle: "full",
              timeZone: "Asia/Kolkata",
            }).format(new Date())}
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-white">
            Game Sessions
          </h1>
          <p className="mt-2 text-base text-slate-400">
            Manage game sessions, reservations, and gaming resources.
          </p>
        </div>
        <div className="flex w-full flex-wrap items-end gap-3 lg:w-auto">
          {isAdminRole(user?.role) && (
            <button
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400"
              onClick={() =>
                setResourceEditor({
                  name: "",
                  gameType: "SNOOKER",
                  displayOrder: resources.length + 1,
                  isActive: true,
                })
              }
              type="button"
            >
              <Plus size={17} /> Add resource
            </button>
          )}
          <label className="block min-w-[145px] flex-1 sm:w-40 sm:flex-none">
            <span className="mb-1.5 block text-sm font-semibold uppercase tracking-wide text-slate-400">
              Game type
            </span>
            <select
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
              onChange={(event) => setFilter(event.target.value)}
              value={filter}
            >
              {FILTERS.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="block min-w-[145px] flex-1 sm:w-40 sm:flex-none">
            <span className="mb-1.5 block text-sm font-semibold uppercase tracking-wide text-slate-400">
              Resource status
            </span>
            <select
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
              onChange={(event) => setStatusFilter(event.target.value)}
              value={statusFilter}
            >
              {STATUS_FILTERS.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      <ToastBridge error={error} />

      {loading ? (
        <p className="rounded-2xl border border-slate-800 bg-[#121723] p-8 text-center text-base text-slate-400">
          Loading gaming floor…
        </p>
      ) : filteredResources.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-[#121723] p-10 text-center">
          <Gamepad2 className="mx-auto text-slate-500" size={30} />
          <p className="mt-3 text-lg font-semibold text-white">
            No resources match these filters
          </p>
          <p className="mt-1 text-sm text-slate-400">
            Choose another game type or status to see the floor.
          </p>
        </div>
      ) : (
        <section
          aria-label="Gaming resources"
          className="grid items-stretch gap-5 md:grid-cols-2 xl:grid-cols-3"
        >
          {filteredResources.map((resource) => {
            const session =
              activeByResource.get(resource.id) ||
              activeSessions.find(
                (item) => item.resourceLabel === resource.name,
              );
            const reservation = resource.reservations?.find(
              (item) => item.status === "RESERVED",
            );
            const maintenance = resource.maintenances?.find(
              (item) => !item.endedAt,
            );
            const status = getResourceStatus(resource);
            const linkedTab = session?.tab || session?.bill;
            const sessionBill = openTabs.find(
              (bill) => bill.id === linkedTab?.id,
            );
            const foodAddonTotal = (sessionBill?.items || [])
              .filter((item) => item.type === "PRODUCT")
              .reduce((total, item) => total + Number(item.lineTotal), 0);
            const resourcePackages = packages.filter(
              (pkg) => pkg.gameType === resource.gameType && pkg.isActive,
            );
            const gameTypeIcon =
              resource.gameType === "PLAYSTATION"
                ? playStationIcon
                : resource.gameType === "SNOOKER"
                  ? snookerIcon
                  : poolIcon;
            const statusStyle = {
              PLAYING: "border-rose-500/30",
              RESERVED: "border-amber-500/30",
              MAINTENANCE: "border-slate-700",
              INACTIVE: "border-slate-800 opacity-70",
              AVAILABLE: "border-slate-800",
            }[status];
            const statusDot = {
              PLAYING: "bg-rose-400",
              RESERVED: "bg-amber-400",
              MAINTENANCE: "bg-slate-400",
              INACTIVE: "bg-slate-500",
              AVAILABLE: "bg-emerald-400",
            }[status];
            const statusFooter = (
              <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-slate-300">
                <span className={`h-1.5 w-1.5 rounded-full ${statusDot}`} />
                {status.charAt(0) + status.slice(1).toLowerCase()}
              </span>
            );

            const isOvertime = session
              ? overtimeSessionIds.has(session.id)
              : false;

            return (
              <article
                key={resource.id}
                className={`flex min-h-[220px] flex-col rounded-xl border bg-[#0b111c] p-3.5 shadow-sm ${
                  isOvertime ? "session-overtime" : statusStyle
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <img
                        alt=""
                        aria-hidden="true"
                        className="h-5 w-5 "
                        src={gameTypeIcon}
                      />
                      <h2 className="truncate text-sm font-bold text-white">
                        {getResourceDisplayName(resource.name)}
                      </h2>
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-400">
                      {resource.gameType === "PLAYSTATION"
                        ? "PlayStation"
                        : `${resource.gameType.charAt(0) + resource.gameType.slice(1).toLowerCase()} table`}
                      {resourcePackages[0]
                        ? ` · ${resourcePackages[0].name}`
                        : ""}
                    </p>
                  </div>
                  {status === "PLAYING" && session ? (
                    <span className="shrink-0 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-rose-300">
                      Playing
                    </span>
                  ) : resourcePackages[0] ? (
                    <span className="shrink-0 text-xs font-bold text-emerald-300">
                      {formatCurrency(resourcePackages[0].basePrice)} /{" "}
                      {resourcePackages[0].durationMinutes}m
                    </span>
                  ) : (
                    <span className="shrink-0 text-[11px] text-slate-500">
                      No price
                    </span>
                  )}
                </div>

                {status === "PLAYING" && session ? (
                  <>
                    <div className="mt-3 rounded-lg border border-slate-800 bg-[#060b14] p-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="shrink-0 text-slate-400">
                          Gamer ({session.players.length}
                          {session.maxPlayersSnapshot
                            ? `/${session.maxPlayersSnapshot}`
                            : ""}
                          ):
                        </span>
                        <span className="min-w-0 truncate text-right font-semibold text-white">
                          {session.players
                            .map((player) => player.displayName)
                            .join(", ")}
                        </span>
                        <button
                          className="shrink-0 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                          onClick={() => {
                            setAddPlayerSession(session);
                            setNewPlayerName("");
                            setNewPlayerTeam("");
                            setError("");
                          }}
                          title="Add player to this session"
                          type="button"
                        >
                          + Player
                        </button>
                      </div>
                      <SessionLiveValues
                        foodAddonTotal={foodAddonTotal}
                        overtimeRoundingMinutes={
                          settings.overtimeRoundingMinutes
                        }
                        session={session}
                      />
                    </div>
                    <div className="mt-auto flex items-center gap-2 pt-3">
                      <button
                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-700 bg-[#151e2b] px-3 py-2 text-xs font-bold text-slate-100 hover:bg-slate-800"
                        onClick={() => openFoodPicker(session)}
                        type="button"
                      >
                        <Hamburger size={15} /> Food
                      </button>
                      <button
                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-500"
                        onClick={() => openEndModal(session)}
                        type="button"
                      >
                        <ReceiptText size={13} /> STOP &amp; BILL
                      </button>
                      <details className="relative">
                        <summary
                          aria-label="More session actions"
                          className="flex cursor-pointer list-none items-center justify-center rounded-lg border border-slate-700 bg-[#151e2b] p-2 text-slate-300 hover:bg-slate-800"
                        >
                          <MoreHorizontal size={16} />
                        </summary>
                        <div className="absolute bottom-full right-0 z-20 mb-2 flex w-48 flex-col gap-1 rounded-lg border border-slate-700 bg-[#131820] p-1.5 shadow-xl">
                          {linkedTab && (
                            <Link
                              className="rounded-md px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-slate-800"
                              to={`/bills?bill=${linkedTab.id}`}
                            >
                              View Group Tab
                            </Link>
                          )}
                          {session.gameType === "PLAYSTATION" && (
                            <button
                              className="rounded-md px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-slate-800"
                              onClick={() => {
                                setSwitchModal(session);
                                setNextGameTitle("");
                                setSwitchOverride(false);
                              }}
                              type="button"
                            >
                              <RefreshCw className="mr-2 inline" size={13} />
                              Switch game
                            </button>
                          )}
                          <button
                            className="rounded-md px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-slate-800"
                            onClick={() => {
                              setAddPlayerSession(session);
                              setNewPlayerName("");
                              setNewPlayerTeam("");
                              setError("");
                            }}
                            type="button"
                          >
                            <UserPlus className="mr-2 inline" size={13} />
                            Add player
                          </button>
                          <button
                            className="rounded-md px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-slate-800"
                            onClick={() => {
                              setChargeModal(session);
                              setDamageAmount("");
                              setDamageReason("");
                            }}
                            type="button"
                          >
                            <ShieldAlert className="mr-2 inline" size={13} />
                            Add charge
                          </button>
                          <button
                            className="rounded-md px-2.5 py-2 text-left text-xs text-rose-300 hover:bg-slate-800"
                            onClick={() => handleCancelSession(session.id)}
                            type="button"
                          >
                            <XCircle className="mr-2 inline" size={13} />
                            Cancel session
                          </button>
                        </div>
                      </details>
                    </div>
                  </>
                ) : status === "RESERVED" && reservation ? (
                  <>
                    <div className="mt-3 flex-1 space-y-1.5 rounded-lg border border-amber-500/20 bg-[#060b14] p-3">
                      <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
                        <CalendarClock size={14} /> Reservation
                      </div>
                      <p className="text-sm font-bold text-white">
                        {reservation.customerName}
                      </p>
                      <p className="text-xs text-slate-300">
                        {formatDateTime(reservation.reservedFor)} ·{" "}
                        {reservation.durationMinutes} minutes
                      </p>
                      {reservation.notes && (
                        <p className="text-xs text-slate-400">
                          {reservation.notes}
                        </p>
                      )}
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
                      {statusFooter}
                      <div className="flex gap-2">
                        <button
                          className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                          onClick={() => openStartModal(resource, reservation)}
                          type="button"
                        >
                          Start
                        </button>
                        <button
                          className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                          onClick={() => handleCancelReservation(reservation)}
                          type="button"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </>
                ) : status === "MAINTENANCE" ? (
                  <>
                    <div className="mt-3 flex-1 rounded-lg border border-slate-800 bg-[#060b14] p-3">
                      <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                        <Wrench size={14} /> Under maintenance
                      </div>
                      <p className="mt-2 text-xs text-slate-300">
                        {maintenance?.reason || "Maintenance in progress"}
                      </p>
                      {maintenance && (
                        <p className="mt-1 text-[11px] text-slate-500">
                          Since {formatDateTime(maintenance.startedAt)}
                        </p>
                      )}
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
                      {statusFooter}
                      {isAdminRole(user?.role) && (
                        <button
                          className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-800"
                          onClick={() => handleRestoreResource(resource)}
                          type="button"
                        >
                          Restore
                        </button>
                      )}
                    </div>
                  </>
                ) : status === "INACTIVE" ? (
                  <>
                    <p className="mt-3 flex-1 rounded-lg border border-slate-800 bg-[#060b14] p-3 text-xs text-slate-400">
                      This resource is disabled and hidden from normal
                      operations.
                    </p>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
                      {statusFooter}
                      {isAdminRole(user?.role) && (
                        <button
                          className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-800"
                          onClick={() => setResourceEditor({ ...resource })}
                          type="button"
                        >
                          Enable
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="mt-3 flex-1 rounded-lg border border-slate-800 bg-[#060b14] p-3">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                        Packages
                      </p>
                      <div className="mt-2 space-y-1.5">
                        {resourcePackages.slice(0, 3).map((pkg) => (
                          <div
                            key={pkg.id}
                            className="flex justify-between gap-3 text-xs"
                          >
                            <span className="truncate text-slate-200">
                              {pkg.name} · {pkg.durationMinutes}m
                            </span>
                            <span className="shrink-0 font-semibold text-emerald-300">
                              {formatCurrency(pkg.basePrice)}
                            </span>
                          </div>
                        ))}
                        {resourcePackages.length > 3 && (
                          <p className="text-[11px] text-slate-500">
                            + {resourcePackages.length - 3} more packages
                          </p>
                        )}
                        {!resourcePackages.length && (
                          <p className="text-xs text-amber-300">
                            No active prices configured.
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
                      {statusFooter}
                      <div className="flex items-center gap-1.5">
                        <button
                          aria-label={`Reserve ${getResourceDisplayName(resource.name)}`}
                          title="Reserve"
                          className="rounded-lg border border-slate-700 bg-[#121b28] p-2 text-slate-300 hover:bg-slate-800"
                          onClick={() => {
                            setReservationEditor(resource);
                            setReservationFields({
                              customerName: "",
                              reservedFor: "",
                              durationMinutes: 60,
                              notes: "",
                            });
                          }}
                          type="button"
                        >
                          <CalendarClock size={15} />
                        </button>
                        <button
                          aria-label={`Start maintenance for ${getResourceDisplayName(resource.name)}`}
                          title="Maintenance"
                          className="rounded-lg border border-slate-700 bg-[#121b28] p-2 text-slate-300 hover:bg-slate-800"
                          onClick={() => {
                            setMaintenanceEditor(resource);
                            setMaintenanceReason("");
                          }}
                          type="button"
                        >
                          <Wrench size={15} />
                        </button>
                        {isAdminRole(user?.role) && (
                          <button
                            aria-label={`Edit ${getResourceDisplayName(resource.name)}`}
                            title="Edit"
                            className="rounded-lg border border-slate-700 bg-[#121b28] p-2 text-slate-300 hover:bg-slate-800"
                            onClick={() => setResourceEditor({ ...resource })}
                            type="button"
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                        <button
                          aria-label={`View ${getResourceDisplayName(resource.name)} history`}
                          title="History"
                          className="rounded-lg border border-slate-700 bg-[#121b28] p-2 text-slate-300 hover:bg-slate-800"
                          onClick={() => showResourceHistory(resource)}
                          type="button"
                        >
                          <History size={15} />
                        </button>
                        <button
                          className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                          disabled={!resourcePackages.length}
                          onClick={() => openStartModal(resource)}
                          type="button"
                        >
                          Start
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </section>
      )}

      {startModalOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <div className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-700 bg-[#131820] p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-bold text-white">Start Session</h3>
                <p className="mt-1 text-sm text-slate-400">
                  {getResourceDisplayName(selectedResource?.name || "")} ·{" "}
                  {GAME_TYPE_INFO[gameType]?.label || gameType}
                </p>
              </div>
              <button
                aria-label="Close"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                onClick={() => setStartModalOpen(false)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>
            <form className="mt-5 space-y-4" onSubmit={handleStartSession}>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="min-w-0 space-y-4">
                  <label className="block rounded-xl border border-slate-800 bg-[#0b0f15] p-3.5">
                    <span className="mb-1.5 block text-sm font-medium text-slate-300">
                      Pricing Package
                    </span>
                    <select
                      className="w-full rounded-xl border border-slate-700 bg-[#131820] px-3.5 py-2.5 text-sm text-white"
                      onChange={(e) => setPackageId(e.target.value)}
                      required
                      value={packageId}
                    >
                      {gamePackages.map((pkg) => (
                        <option key={pkg.id} value={pkg.id}>
                          {pkg.name} — {formatCurrency(pkg.basePrice)}
                          {pkg.maxPlayers
                            ? ` (Max ${pkg.maxPlayers} players)`
                            : ""}
                          {pkg.maxPlayers &&
                          (pkg.extraPlayerApplies ||
                            !(
                              pkg.code?.startsWith("SNOOKER_RD_") &&
                              Number(pkg.durationMinutes) === 30 &&
                              settings.rdExtraChargeOn30Min === false
                            ))
                            ? ` · +₹${Number(pkg.extraPlayerCharge || 0) > 0 ? Number(pkg.extraPlayerCharge) : 50}/extra`
                            : ""}
                        </option>
                      ))}
                    </select>
                    <span className="mt-1.5 block text-xs text-slate-500">
                      Duration and table charge for this game.
                    </span>
                  </label>

                  <div className="space-y-2.5 rounded-xl border border-slate-800 bg-[#0b0f15] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-300">
                    Players
                    {selectedPkg?.maxPlayers
                      ? ` · up to ${selectedPkg.maxPlayers}`
                      : ""}
                  </span>
                  <span className="text-xs text-slate-500">
                    {validPlayers.length} added
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  {GAME_TYPE_INFO[gameType]?.hint}
                </p>

                {validPlayers.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    {players.map((player, idx) => (
                      <span
                        key={`${player.displayName}-${idx}`}
                        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 py-1 pl-3 pr-1.5 text-sm font-medium text-emerald-200"
                      >
                        {player.displayName}
                        <button
                          aria-label={`Remove ${player.displayName}`}
                          className="rounded-full p-0.5 text-emerald-300 hover:bg-emerald-500/20 hover:text-white"
                          onClick={() => removePlayer(idx)}
                          type="button"
                        >
                          <X size={13} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <input
                    className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-[#131820] px-3.5 py-2.5 text-sm text-white"
                    onChange={(e) => setPlayerInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addPlayerFromInput();
                      }
                    }}
                    placeholder="Player name, press Enter"
                    value={playerInput}
                  />
                  <button
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-500 px-3.5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                    disabled={!playerInput.trim()}
                    onClick={addPlayerFromInput}
                    type="button"
                  >
                    <Plus size={15} /> Add
                  </button>
                </div>

                {extraPlayerCount > 0 && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span>
                        Extra players: {extraPlayerCount} ×{" "}
                        {formatCurrency(extraPlayerRate)}
                      </span>
                      <span className="text-amber-100">
                        {formatCurrency(extraPlayerCharge)}
                      </span>
                    </div>
                    <p className="mt-1 text-amber-300/80">
                      Added to this session and shown on the final bill as
                      &quot;Extra player fee&quot;.
                    </p>
                  </div>
                )}
                  </div>
                </div>

                <div className="min-w-0 space-y-4">
                  <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0b0f15] p-3.5">
                    <div className="space-y-3">
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-medium text-slate-300">
                      Attach to Running {GAME_TYPE_INFO[gameType]?.label || ""} Tab
                    </span>
                    <select
                      className="w-full rounded-xl border border-slate-700 bg-[#131820] px-3.5 py-2.5 text-sm text-white"
                      onChange={(e) => setTargetBillId(e.target.value)}
                      value={targetBillId}
                    >
                      <option value="">Create new Group Tab</option>
                      {eligibleTabs.map((tab) => (
                        <option key={tab.id} value={tab.id}>
                          {tab.tabName || tab.billNumber} (
                          {formatCurrency(tab.total)})
                        </option>
                      ))}
                    </select>
                  </label>

                  {!targetBillId && (
                    <label className="block">
                      <span className="mb-1.5 block text-sm font-medium text-slate-300">
                        Group / Tab Name
                      </span>
                      <input
                        className="w-full rounded-xl border border-slate-700 bg-[#131820] px-3.5 py-2.5 text-sm text-white"
                        onChange={(e) => setTabName(e.target.value)}
                        placeholder="e.g. Rahul & Friends"
                        value={tabName}
                      />
                    </label>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Food and drinks for this group go on the same tab. The table
                  charge is added when the game ends.
                </p>
              </div>

              {gameType === "PLAYSTATION" && (
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium text-slate-300">
                    Initial Game Title
                  </span>
                  <input
                    className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                    onChange={(e) => setCurrentGameTitle(e.target.value)}
                    placeholder="e.g. FC 25 / GTA V"
                    value={currentGameTitle}
                  />
                </label>
              )}

                  <input
                    className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Session notes (optional)"
                    value={notes}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-300"
                  onClick={() => setStartModalOpen(false)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  disabled={submitting || validPlayers.length === 0}
                  type="submit"
                >
                  {submitting ? "Starting…" : "Start Session"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {endingSession && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-3">
          <div
            aria-live="polite"
            className="w-full max-w-sm rounded-2xl border border-slate-700 bg-[#131820] p-5 text-center shadow-2xl"
          >
            <RefreshCw
              className="mx-auto animate-spin text-emerald-400"
              size={24}
            />
            <h3 className="mt-3 text-base font-bold text-white">
              Preparing final bill
            </h3>
            <p className="mt-1 text-sm text-slate-400">
              {getResourceDisplayName(endingSession.resourceLabel)} · ending
              session…
            </p>
          </div>
        </div>
      )}

      {finalizedBill && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4">
          <div className="max-h-[94vh] w-full max-w-7xl overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Bill {finalizedBill.billNumber}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {finalizedBill.tabName || "Game session tab"} · settle the
                  bill and collect payment.
                </p>
              </div>
              <button
                aria-label="Close payment popup"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                onClick={() => {
                  setFinalizedBill(null);
                  setError("");
                }}
                type="button"
              >
                <X size={17} />
              </button>
            </div>

            <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.05fr)_minmax(0,1.05fr)]">
              <section className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
                <div className="flex items-center justify-between gap-3">
                  <h4 className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Bill items ({finalizedBill.items.length})
                  </h4>
                {finalizedBillHasUnassignedItems && (
                  <span className="text-[10px] font-semibold text-amber-600">
                    Pick a settlement mode
                  </span>
                )}
              </div>
              {finalizedGameItems.length > 0 && (
                <div className="mt-2">
                  <h5 className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                    Game session charges
                  </h5>
                  {finalizedGameItems.map(renderFinalBillItem)}
                </div>
              )}
              {finalizedFoodItems.length > 0 && (
                <div className="mt-2">
                  <h5 className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                    Food &amp; refreshments
                  </h5>
                  {finalizedFoodItems.map(renderFinalBillItem)}
                </div>
              )}
              {finalizedOtherItems.length > 0 && (
                <div className="mt-2">
                  <h5 className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                    Other charges
                  </h5>
                  {finalizedOtherItems.map(renderFinalBillItem)}
                </div>
              )}
              {!finalizedBill.items.length && (
                <p className="py-2 text-xs text-slate-400">No bill items.</p>
              )}
              <div className="mt-3 flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                <span>Grand total</span>
                <span>{formatCurrency(finalizedBill.total)}</span>
              </div>
              <div className="mt-1 flex justify-between text-[11px] text-slate-500">
                <span>Paid</span>
                <span>{formatCurrency(finalizedBill.amountPaid)}</span>
              </div>
              <div className="mt-0.5 flex justify-between text-xs font-semibold text-amber-600">
                <span>Balance due</span>
                <span>{formatCurrency(finalizedBillDue)}</span>
              </div>
              </section>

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
                      ? `Equal Split (${finalizedPayers.length})`
                      : "Equal Split",
                  ],
                  ["CUSTOM", "Custom Share"],
                ].map(([value, label]) => {
                  const active = settlementMode === value;
                  const disabled = value !== "SINGLE" && !canSplitSettlement;
                  return (
                    <button
                      key={value}
                      className={`flex-1 rounded-full px-3 py-2 text-xs font-semibold transition ${
                        active
                          ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200"
                          : "text-slate-400 hover:text-slate-600"
                      } ${disabled ? "cursor-not-allowed opacity-40" : ""}`}
                      disabled={disabled || submitting}
                      onClick={() => handleSelectSettlementMode(value)}
                      type="button"
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {settlementMode === "SINGLE" && (
                <>
                  <p className="mt-3 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Who pays the entire bill?
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {finalizedPayers.map((payer) => {
                      const active = settlementPayerId === payer.id;
                      return (
                        <button
                          key={payer.id}
                          className={`rounded-xl border p-3 text-left transition ${
                            active
                              ? "border-rose-300 bg-rose-50/70 ring-1 ring-rose-200"
                              : "border-slate-200 bg-white hover:border-slate-300"
                          }`}
                          disabled={submitting}
                          onClick={() => handleSelectSinglePayer(payer.id)}
                          type="button"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-900">
                              {payer.name}
                            </span>
                            <span className="text-sm font-semibold text-amber-600">
                              {formatCurrency(finalizedBill.total)}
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
              )}

              {settlementMode === "EQUAL" && (
                <>
                  <p className="mt-3 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Split equally · {formatCurrency(equalShareAmount)} each
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {finalizedPayers.map((payer) => (
                      <div
                        key={payer.id}
                        className="rounded-xl border border-slate-200 bg-white p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {payer.name}
                          </span>
                          <span className="text-sm font-semibold text-amber-600">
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
              )}

              {settlementMode === "CUSTOM" && (
                <>
                  <div className="mt-3 flex items-center justify-between">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Set each payer&apos;s share
                    </p>
                    <span
                      className={`text-[10px] font-semibold ${
                        Math.abs(customShareRemaining) < 0.005
                          ? "text-emerald-600"
                          : "text-amber-600"
                      }`}
                    >
                      {Math.abs(customShareRemaining) < 0.005
                        ? "Fully allocated"
                        : `${formatCurrency(Math.abs(customShareRemaining))} ${
                            customShareRemaining > 0 ? "left" : "over"
                          }`}
                    </span>
                  </div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {finalizedPayers.map((payer) => (
                      <label
                        key={payer.id}
                        className="rounded-xl border border-slate-200 bg-white p-3"
                      >
                        <span className="text-sm font-semibold text-slate-900">
                          {payer.name}
                        </span>
                        <input
                          className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm text-slate-900"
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
                        submitting || Math.abs(customShareRemaining) > 0.005
                      }
                      onClick={handleApplyCustomShares}
                      type="button"
                    >
                      Apply custom share
                    </button>
                  </div>
                </>
              )}
            </section>

              <section className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <h4 className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  <Wallet size={12} />
                  Collect payment
                </h4>
              {finalizedBillDue <= 0 ? (
                <p className="mt-2 text-xs font-semibold text-emerald-600">
                  This bill is paid in full.
                </p>
              ) : (
                <>
                  <div className="mt-2 space-y-2">
                    {finalizedPayers.length > 0 && (
                      <label className="block">
                        <span className="mb-1 block text-[10px] font-medium text-slate-500">
                          Who is paying?
                        </span>
                        <select
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
                          onChange={(event) => {
                            setPaymentPayerId(event.target.value);
                            setPaymentAmount(
                              event.target.value
                                ? getPayerRemaining(
                                    finalizedBill,
                                    event.target.value,
                                  ).toFixed(2)
                                : "",
                            );
                            setSplitCash("");
                            setSplitUpi("");
                          }}
                          value={paymentPayerId}
                        >
                          <option value="">Select payer</option>
                          {finalizedPayers.map((payer) => (
                            <option
                              key={payer.id}
                              disabled={
                                getPayerRemaining(finalizedBill, payer.id) <= 0
                              }
                              value={payer.id}
                            >
                              {payer.name} ·{" "}
                              {formatCurrency(
                                getPayerRemaining(finalizedBill, payer.id),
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
                            className={`inline-flex items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-[11px] font-semibold transition ${
                              paymentMethod === value
                                ? "border-emerald-500 bg-emerald-50 text-emerald-600 shadow-sm"
                                : "border-slate-200 bg-white text-slate-500 hover:border-emerald-300 hover:text-emerald-600"
                            }`}
                            onClick={() => {
                              setPaymentMethod(value);
                              setSplitCash("");
                              setSplitUpi("");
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

                  {paymentMethod === "CASH_UPI" ? (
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
                              setSplitCash(value);
                              const cash = Number(value) || 0;
                              setSplitUpi(
                                round2(
                                  Math.max(0, paymentLimit - cash),
                                ).toFixed(2),
                              );
                            }}
                            step="0.01"
                            type="number"
                            value={splitCash}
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
                              setSplitUpi(value);
                              const upi = Number(value) || 0;
                              setSplitCash(
                                round2(Math.max(0, paymentLimit - upi)).toFixed(
                                  2,
                                ),
                              );
                            }}
                            step="0.01"
                            type="number"
                            value={splitUpi}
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
                          max={paymentLimit}
                          min="0.01"
                          onChange={(event) =>
                            setPaymentAmount(event.target.value)
                          }
                          step="0.01"
                          type="number"
                          value={paymentAmount}
                        />
                      </span>
                    </label>
                  )}

                  <label className="mt-2 block">
                    <span className="mb-1 block text-[10px] font-medium text-slate-500">
                      Reference (optional)
                    </span>
                    <input
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
                      maxLength="80"
                      onChange={(event) =>
                        setPaymentReference(event.target.value)
                      }
                      placeholder="UPI / receipt reference"
                      value={paymentReference}
                    />
                  </label>

                  <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                    <div>
                      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                        Balance due
                      </p>
                      <p className="text-sm font-bold text-slate-900">
                        {formatCurrency(finalizedBillDue)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-600 disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={submitting}
                        onClick={payLaterSessionBill}
                        type="button"
                      >
                        <CalendarClock size={14} strokeWidth={2.4} />
                        Pay later
                      </button>
                      <button
                        className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:brightness-110 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={
                          submitting ||
                          finalizedBillHasUnassignedItems ||
                          (finalizedPayers.length > 0 && !paymentPayerId) ||
                          (paymentMethod === "CASH_UPI"
                            ? !splitCash && !splitUpi
                            : !paymentAmount)
                        }
                        onClick={collectSessionPayment}
                        type="button"
                      >
                        {submitting ? (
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
                  </div>
                </>
              )}
              </section>
            </div>
          </div>
        </div>
      )}

      {switchModal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <form
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-[#131820] p-6"
            onSubmit={handleSwitchGame}
          >
            <h3 className="text-lg font-bold text-white">
              Switch PlayStation Game
            </h3>
            <p className="text-sm text-slate-400">
              Switches used: {switchModal.gameSwitchesCount} / 1 allowed without
              override.
            </p>
            <input
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
              onChange={(e) => setNextGameTitle(e.target.value)}
              placeholder="New game title (e.g. Tekken 8)"
              required
              value={nextGameTitle}
            />
            {switchModal.gameSwitchesCount >= 1 && (
              <label className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-300">
                <input
                  checked={switchOverride}
                  onChange={(e) => setSwitchOverride(e.target.checked)}
                  type="checkbox"
                />
                Owner / Manager override for extra switch
              </label>
            )}
            <div className="flex justify-end gap-2">
              <button
                className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300"
                onClick={() => setSwitchModal(null)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950"
                type="submit"
              >
                Confirm Switch
              </button>
            </div>
          </form>
        </div>
      )}

      {addPlayerSession && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <form
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-[#131820] p-6 shadow-2xl"
            onSubmit={handleAddPlayerToSession}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-white">
                  Add Player to Session
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  {getResourceDisplayName(addPlayerSession.resourceLabel)} ·{" "}
                  {addPlayerSession.packageNameSnapshot ||
                    addPlayerSession.gameType}
                </p>
              </div>
              <button
                aria-label="Close add player form"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                onClick={() => setAddPlayerSession(null)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0b0f15] p-3 text-xs text-slate-300">
              <p className="font-semibold text-slate-200">
                Current Players ({addPlayerSession.players?.length || 0}
                {addPlayerSession.maxPlayersSnapshot
                  ? ` / Max ${addPlayerSession.maxPlayersSnapshot}`
                  : ""}
                )
              </p>
              <p className="mt-1 text-slate-400">
                {(addPlayerSession.players || [])
                  .map((p) => p.displayName)
                  .join(", ") || "None"}
              </p>
            </div>

            {addPlayerSession.maxPlayersSnapshot &&
              (addPlayerSession.players?.length || 0) >=
                Number(addPlayerSession.maxPlayersSnapshot) && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                  Player limit ({addPlayerSession.maxPlayersSnapshot}) reached.
                  Adding another player adds{" "}
                  <span className="font-bold">
                    {formatCurrency(
                      Number(addPlayerSession.extraPlayerChargeSnapshot || 0) >
                        0
                        ? Number(addPlayerSession.extraPlayerChargeSnapshot)
                        : 50,
                    )}
                  </span>{" "}
                  as an extra player fee on this session and final bill.
                </div>
              )}

            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-300">
                Player Name
              </span>
              <input
                autoFocus
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                minLength="1"
                onChange={(e) => setNewPlayerName(e.target.value)}
                placeholder="e.g. Rohan"
                required
                value={newPlayerName}
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-300">
                Team / Side (Optional)
              </span>
              <input
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                onChange={(e) => setNewPlayerTeam(e.target.value)}
                placeholder="e.g. Team A"
                value={newPlayerTeam}
              />
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
                onClick={() => setAddPlayerSession(null)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                disabled={submitting || !newPlayerName.trim()}
                type="submit"
              >
                {submitting ? "Adding…" : "Add Player"}
              </button>
            </div>
          </form>
        </div>
      )}

      {chargeModal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <form
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-[#131820] p-6"
            onSubmit={handleAddExtraCharge}
          >
            <h3 className="text-lg font-bold text-white">
              Add Damage / Extra Charge
            </h3>
            <input
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
              min="1"
              onChange={(e) => setDamageAmount(e.target.value)}
              placeholder="Amount (₹)"
              required
              step="0.01"
              type="number"
              value={damageAmount}
            />
            <input
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
              minLength="3"
              onChange={(e) => setDamageReason(e.target.value)}
              placeholder="Reason (e.g. Controller grip / cue tip damage)"
              required
              value={damageReason}
            />
            <div className="flex justify-end gap-2">
              <button
                className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300"
                onClick={() => setChargeModal(null)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950"
                type="submit"
              >
                Add Charge
              </button>
            </div>
          </form>
        </div>
      )}

      {resourceEditor && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <form
            className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-700 bg-[#131820] p-6 shadow-2xl"
            onSubmit={handleSaveResource}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-bold text-white">
                  {resourceEditor.id ? "Edit resource" : "Add gaming resource"}
                </h3>
                <p className="mt-1 text-sm text-slate-400">
                  Configure an actual Snooker, Pool or PlayStation station.
                </p>
              </div>
              <button
                aria-label="Close resource form"
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800"
                onClick={() => setResourceEditor(null)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-300">
                Display name / identifier
              </span>
              <input
                autoFocus
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-3 text-sm text-white"
                maxLength="50"
                minLength="2"
                onChange={(event) =>
                  setResourceEditor((prev) => ({
                    ...prev,
                    name: event.target.value,
                  }))
                }
                required
                value={resourceEditor.name}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-300">
                  Game type
                </span>
                <select
                  className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-3 text-sm text-white"
                  onChange={(event) =>
                    setResourceEditor((prev) => ({
                      ...prev,
                      gameType: event.target.value,
                    }))
                  }
                  value={resourceEditor.gameType}
                >
                  <option value="SNOOKER">Snooker</option>
                  <option value="POOL">Pool</option>
                  <option value="PLAYSTATION">PlayStation</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-300">
                  Display order
                </span>
                <input
                  className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-3 text-sm text-white"
                  min="0"
                  onChange={(event) =>
                    setResourceEditor((prev) => ({
                      ...prev,
                      displayOrder: event.target.value,
                    }))
                  }
                  type="number"
                  value={resourceEditor.displayOrder ?? 0}
                />
              </label>
            </div>
            {resourceEditor.id && (
              <label className="flex items-center gap-2 text-sm text-slate-300">
                <input
                  checked={Boolean(resourceEditor.isActive)}
                  onChange={(event) =>
                    setResourceEditor((prev) => ({
                      ...prev,
                      isActive: event.target.checked,
                    }))
                  }
                  type="checkbox"
                />
                Resource enabled
              </label>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm text-slate-300"
                onClick={() => setResourceEditor(null)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-50"
                disabled={submitting}
                type="submit"
              >
                {submitting ? "Saving…" : "Save resource"}
              </button>
            </div>
          </form>
        </div>
      )}

      {reservationEditor && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <form
            className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-700 bg-[#131820] p-6 shadow-2xl"
            onSubmit={handleCreateReservation}
          >
            <div>
              <h3 className="text-xl font-bold text-white">
                Reserve {getResourceDisplayName(reservationEditor.name)}
              </h3>
              <p className="mt-1 text-sm text-slate-400">
                The resource will remain unavailable until the reservation is
                started or cancelled.
              </p>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-300">
                Customer / group name
              </span>
              <input
                autoFocus
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-3 text-sm text-white"
                maxLength="80"
                onChange={(event) =>
                  setReservationFields((prev) => ({
                    ...prev,
                    customerName: event.target.value,
                  }))
                }
                required
                value={reservationFields.customerName}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-300">
                  Reservation date / time (IST)
                </span>
                <input
                  className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-3 text-sm text-white"
                  onChange={(event) =>
                    setReservationFields((prev) => ({
                      ...prev,
                      reservedFor: event.target.value,
                    }))
                  }
                  required
                  type="datetime-local"
                  value={reservationFields.reservedFor}
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-300">
                  Duration (minutes)
                </span>
                <input
                  className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-3 text-sm text-white"
                  max="600"
                  min="1"
                  onChange={(event) =>
                    setReservationFields((prev) => ({
                      ...prev,
                      durationMinutes: event.target.value,
                    }))
                  }
                  required
                  type="number"
                  value={reservationFields.durationMinutes}
                />
              </label>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-300">
                Notes (optional)
              </span>
              <textarea
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-3 text-sm text-white"
                maxLength="300"
                onChange={(event) =>
                  setReservationFields((prev) => ({
                    ...prev,
                    notes: event.target.value,
                  }))
                }
                rows="2"
                value={reservationFields.notes}
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm text-slate-300"
                onClick={() => setReservationEditor(null)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-50"
                disabled={submitting}
                type="submit"
              >
                {submitting ? "Reserving…" : "Confirm reservation"}
              </button>
            </div>
          </form>
        </div>
      )}

      {maintenanceEditor && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <form
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-[#131820] p-6 shadow-2xl"
            onSubmit={handleStartMaintenance}
          >
            <div>
              <h3 className="text-xl font-bold text-white">
                Start maintenance
              </h3>
              <p className="mt-1 text-sm text-slate-400">
                {maintenanceEditor.name} will be unavailable until restored by
                an administrator.
              </p>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-300">
                Reason (required)
              </span>
              <textarea
                autoFocus
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-3 text-sm text-white"
                maxLength="300"
                minLength="3"
                onChange={(event) => setMaintenanceReason(event.target.value)}
                required
                rows="3"
                value={maintenanceReason}
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm text-slate-300"
                onClick={() => setMaintenanceEditor(null)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-50"
                disabled={submitting}
                type="submit"
              >
                {submitting ? "Saving…" : "Start maintenance"}
              </button>
            </div>
          </form>
        </div>
      )}

      {historyResource && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-700 bg-[#131820] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-bold text-white">
                  {historyResource.name} history
                </h3>
                <p className="mt-1 text-sm text-slate-400">
                  Recent sessions, reservations and maintenance records.
                </p>
              </div>
              <button
                aria-label="Close history"
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800"
                onClick={() => {
                  setHistoryResource(null);
                  setResourceHistory(null);
                }}
                type="button"
              >
                <X size={18} />
              </button>
            </div>
            {!resourceHistory ? (
              <p className="py-8 text-center text-slate-400">
                Loading resource history…
              </p>
            ) : (
              <div className="mt-5 space-y-6">
                <section>
                  <h4 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
                    Sessions
                  </h4>
                  <div className="divide-y divide-slate-800 rounded-xl border border-slate-800">
                    {resourceHistory.sessions.map((session) => (
                      <div
                        key={session.id}
                        className="flex flex-wrap justify-between gap-2 p-3 text-sm"
                      >
                        <span className="text-white">
                          {session.packageNameSnapshot || session.gameType} ·{" "}
                          {session.status}
                        </span>
                        <span className="text-slate-400">
                          {formatDateTime(session.startedAt)} ·{" "}
                          {session.calculatedCharge
                            ? formatCurrency(session.calculatedCharge)
                            : "—"}
                        </span>
                      </div>
                    ))}
                    {!resourceHistory.sessions.length && (
                      <p className="p-3 text-sm text-slate-500">
                        No session history.
                      </p>
                    )}
                  </div>
                </section>
                <section>
                  <h4 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
                    Reservations
                  </h4>
                  <div className="divide-y divide-slate-800 rounded-xl border border-slate-800">
                    {resourceHistory.reservations.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap justify-between gap-2 p-3 text-sm"
                      >
                        <span className="text-white">
                          {item.customerName} · {item.status}
                        </span>
                        <span className="text-slate-400">
                          {formatDateTime(item.reservedFor)} ·{" "}
                          {item.durationMinutes} min
                        </span>
                      </div>
                    ))}
                    {!resourceHistory.reservations.length && (
                      <p className="p-3 text-sm text-slate-500">
                        No reservation history.
                      </p>
                    )}
                  </div>
                </section>
                <section>
                  <h4 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
                    Maintenance
                  </h4>
                  <div className="divide-y divide-slate-800 rounded-xl border border-slate-800">
                    {resourceHistory.maintenances.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap justify-between gap-2 p-3 text-sm"
                      >
                        <span className="text-white">{item.reason}</span>
                        <span className="text-slate-400">
                          {formatDateTime(item.startedAt)} →{" "}
                          {item.endedAt
                            ? formatDateTime(item.endedAt)
                            : "In progress"}
                        </span>
                      </div>
                    ))}
                    {!resourceHistory.maintenances.length && (
                      <p className="p-3 text-sm text-slate-500">
                        No maintenance history.
                      </p>
                    )}
                  </div>
                </section>
              </div>
            )}
          </div>
        </div>
      )}

      {foodSession && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-3 sm:p-5">
          <form
            className="flex h-[min(40rem,92vh)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#101722] shadow-2xl"
            onSubmit={handleAddFoodToTab}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-3.5 sm:px-5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
                  <ShoppingBasket size={19} />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold uppercase tracking-wide text-white">
                    Add food &amp; refreshments
                  </h3>
                  <p className="mt-0.5 truncate text-xs text-slate-400">
                    Delivering to:{" "}
                    {foodSession.playerGroup ||
                      getResourceDisplayName(foodSession.resourceLabel)}
                  </p>
                </div>
              </div>
              <button
                aria-label="Close food selector"
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
                onClick={() => setFoodSession(null)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 border-b border-slate-800 px-4 py-3 sm:px-5">
              <label className="relative block">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                  size={16}
                />
                <input
                  aria-label="Search products"
                  className="w-full rounded-xl border border-slate-800 bg-[#0b111b] py-2.5 pl-10 pr-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-emerald-500/60"
                  onChange={(event) => setFoodSearch(event.target.value)}
                  placeholder="Search food & refreshments..."
                  value={foodSearch}
                />
              </label>
              <div
                aria-label="Product categories"
                className="flex gap-2 overflow-x-auto pb-0.5"
              >
                <button
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold ${foodCategoryId === "ALL" ? "bg-emerald-500 text-slate-950" : "border border-slate-700 text-slate-300 hover:bg-slate-800"}`}
                  onClick={() => setFoodCategoryId("ALL")}
                  type="button"
                >
                  All
                </button>
                {foodCategories.map((category) => (
                  <button
                    key={category.id}
                    className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold ${foodCategoryId === category.id ? "bg-emerald-500 text-slate-950" : "border border-slate-700 text-slate-300 hover:bg-slate-800"}`}
                    onClick={() => setFoodCategoryId(category.id)}
                    type="button"
                  >
                    {category.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="min-h-0 flex-1 overscroll-contain overflow-y-auto px-4 py-3 sm:px-5">
              {foodLoading ? (
                <p className="py-10 text-center text-sm text-slate-400">
                  Loading products…
                </p>
              ) : visibleFoodProducts.length ? (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {visibleFoodProducts.map((product) => {
                    const quantity = foodCart[product.id] || 0;
                    return (
                      <div
                        key={product.id}
                        className="flex min-w-0 items-center justify-between gap-2.5 rounded-xl border border-slate-800 bg-[#0b111b] p-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-100 sm:text-sm">
                            {product.name}
                          </p>
                          <p className="mt-1 text-[11px] text-slate-500">
                            <span className="font-bold text-emerald-300">
                              {formatCurrency(product.price)}
                            </span>
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            aria-label={`Decrease ${product.name}`}
                            className="grid size-8 place-items-center rounded-lg border border-slate-800 bg-[#080d15] text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                            disabled={!quantity}
                            onClick={() =>
                              setFoodCart((prev) => ({
                                ...prev,
                                [product.id]: Math.max(
                                  0,
                                  (prev[product.id] || 0) - 1,
                                ),
                              }))
                            }
                            type="button"
                          >
                            <Minus size={13} />
                          </button>
                          <span className="w-6 text-center text-xs font-bold text-white">
                            {quantity}
                          </span>
                          <button
                            aria-label={`Increase ${product.name}`}
                            className="grid size-8 place-items-center rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
                            onClick={() =>
                              setFoodCart((prev) => ({
                                ...prev,
                                [product.id]: (prev[product.id] || 0) + 1,
                              }))
                            }
                            type="button"
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="py-10 text-center text-sm text-slate-400">
                  {foodProducts.length
                    ? "No products match your search or category."
                    : "No counter products are available."}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-[#0b111b] px-4 py-3.5 sm:px-5">
              <p className="text-xs text-slate-400">
                Order Subtotal:{" "}
                <span className="font-bold text-emerald-300">
                  {formatCurrency(foodOrderSubtotal)}
                </span>
              </p>
              <div className="flex items-center gap-2">
                <button
                  className="rounded-lg px-3 py-2 text-xs font-medium text-slate-400 hover:bg-slate-800 hover:text-white"
                  onClick={() => setFoodSession(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={
                    submitting ||
                    foodLoading ||
                    !Object.values(foodCart).some((quantity) => quantity > 0)
                  }
                  type="submit"
                >
                  <Plus size={15} />{" "}
                  {submitting
                    ? "Adding to session bill…"
                    : "Add to session bill"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
