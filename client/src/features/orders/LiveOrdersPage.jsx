import { Check, ChefHat, Clock, Loader2, Receipt } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, getErrorMessage } from "../auth/api";
import { formatCurrency } from "../../lib/format";
import { useRealtime } from "../../realtime/SocketProvider";

const COLUMNS = [
  {
    id: "new",
    title: "New Orders",
    dot: "bg-rose-500",
    statuses: ["PENDING"],
    empty: "No pending orders",
  },
  {
    id: "preparing",
    title: "Preparing",
    dot: "bg-amber-500",
    statuses: ["PREPARING"],
    empty: "No orders cooking",
  },
  {
    id: "done",
    title: "Ready & Completed",
    dot: "bg-emerald-500",
    statuses: ["READY", "COMPLETED"],
    empty: "No orders served yet",
  },
];

const ACTIONS = {
  PENDING: { label: "Start Preparing", next: "PREPARING", tone: "amber" },
  PREPARING: { label: "Mark Ready", next: "READY", tone: "emerald" },
  READY: { label: "Ready & Served", next: "COMPLETED", tone: "emerald" },
};

const ACTION_TONES = {
  amber: "border-amber-500/40 text-amber-300 hover:bg-amber-500/10",
  emerald: "border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10",
};

function formatTime(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(value));
}

export default function LiveOrdersPage() {
  const { revision } = useRealtime();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/orders/live");
      setOrders(data.orders);
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(load);
  }, [load, revision]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 25_000);
    return () => clearInterval(timer);
  }, [load]);

  async function advance(order, next) {
    setBusyId(order.id);
    try {
      await api.patch(`/orders/${order.id}/status`, { status: next });
      setOrders((prev) =>
        prev.map((entry) =>
          entry.id === order.id ? { ...entry, status: next } : entry,
        ),
      );
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusyId("");
    }
  }

  const grouped = useMemo(() => {
    const map = {};
    for (const column of COLUMNS) map[column.id] = [];
    for (const order of orders) {
      const column = COLUMNS.find((entry) =>
        entry.statuses.includes(order.status),
      );
      if (column) map[column.id].push(order);
    }
    return map;
  }, [orders]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Live Orders Board
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Real-time kitchen order stream powered by WebSockets.
          </p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-75" />
            <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
          </span>
          Live
        </span>
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300"
        >
          {error}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-3 h-[calc(100vh-230px)]">
        {COLUMNS.map((column) => {
          const columnOrders = grouped[column.id] || [];
          return (
            <section
              key={column.id}
              className="flex max-h-[calc(100vh-230px)] flex-col rounded-2xl border border-slate-800 bg-slate-800/60 p-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className={`size-2.5 rounded-full ${column.dot}`} />
                  <h2 className="font-display text-base font-bold text-white">
                    {column.title}
                  </h2>
                </div>
                <span className="min-w-6 rounded-full bg-slate-900 px-2 py-0.5 text-center text-xs font-semibold text-slate-200">
                  {columnOrders.length}
                </span>
              </div>

              <div className="mt-4 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
                {columnOrders.length === 0 && !loading && (
                  <div className="grid place-items-center rounded-xl border border-dashed border-slate-700 px-4 py-10 text-sm text-slate-400">
                    {column.empty}
                  </div>
                )}

                {columnOrders.map((order) => {
                  const action = ACTIONS[order.status];
                  return (
                    <article
                      key={order.id}
                      className="rounded-xl border border-slate-700 bg-slate-900 p-4 shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate font-display text-base font-bold text-white">
                            {order.tableName}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400">
                            <Clock size={12} />
                            {formatTime(order.createdAt)}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-sm font-bold text-white">
                          {formatCurrency(order.total)}
                        </span>
                      </div>

                      <ul className="mt-3 space-y-1.5 border-t border-slate-800 pt-3">
                        {order.items.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between gap-3 text-sm"
                          >
                            <span className="text-slate-200">
                              {item.quantity}x {item.name}
                            </span>
                            <span className="shrink-0 text-slate-400">
                              {formatCurrency(item.lineTotal)}
                            </span>
                          </li>
                        ))}
                      </ul>

                      {order.tab && order.tab.orderCount > 1 && (
                        <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-800/50 px-3 py-2 text-xs text-slate-400">
                          <span className="flex items-center gap-1.5">
                            <Receipt size={12} />
                            {order.tab.billNumber} · {order.tab.orderCount}{" "}
                            orders
                          </span>
                          <span className="font-semibold text-slate-200">
                            Grand {formatCurrency(order.tab.total)}
                          </span>
                        </div>
                      )}

                      {action ? (
                        <button
                          className={`mt-3 flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition disabled:opacity-60 ${ACTION_TONES[action.tone]}`}
                          disabled={busyId === order.id}
                          onClick={() => advance(order, action.next)}
                          type="button"
                        >
                          {busyId === order.id ? (
                            <Loader2 className="animate-spin" size={15} />
                          ) : order.status === "PREPARING" ? (
                            <ChefHat size={15} />
                          ) : (
                            <Check size={15} />
                          )}
                          {action.label}
                        </button>
                      ) : (
                        <p className="mt-3 flex items-center justify-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm font-semibold text-emerald-300">
                          <Check size={15} /> Served
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
