import { ArrowRight, Coffee, Gamepad2, Receipt, Wallet } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, getErrorMessage } from "../auth/api";
import {
  estimateSessionCharge,
  formatCurrency,
  formatElapsed,
} from "../../lib/format";
import { useVisibleNowMs } from "../../hooks/useVisibleNowMs";
import { ToastBridge } from "../../lib/toast";
import { useRealtime } from "../../realtime/SocketProvider";

// Kept in sync with the Owner Reports chart palette for a consistent look.
const CATEGORY_COLORS = ["#22c55e", "#3b82f6", "#f59e0b", "#ef4444"];
const RING_CIRCUMFERENCE = 2 * Math.PI * 39;

const DoughnutChart = memo(function DoughnutChart({ categories, total }) {
  const [hovered, setHovered] = useState(null);
  const chartRef = useRef(null);

  const segments = categories.map((category, index) => {
    const segment =
      total > 0 ? (category.value / total) * RING_CIRCUMFERENCE : 0;
    const offset = categories
      .slice(0, index)
      .reduce(
        (sum, entry) =>
          sum + (total > 0 ? (entry.value / total) * RING_CIRCUMFERENCE : 0),
        0,
      );
    return { ...category, segment, offset };
  });

  function handlePointerMove(event) {
    const node = chartRef.current;
    if (!node || total <= 0) {
      if (hovered) setHovered(null);
      return;
    }

    const rect = node.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    const radius = Math.hypot(dx, dy);
    const ringRadius = rect.width * 0.39;

    // Only react when the pointer is over the coloured ring, not the hole.
    if (Math.abs(radius - ringRadius) > rect.width * 0.12) {
      if (hovered) setHovered(null);
      return;
    }

    const fromTop = ((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 360) % 360;
    const fraction = fromTop / 360;
    let cumulative = 0;
    let match = segments[segments.length - 1];

    for (const segment of segments) {
      const share = total > 0 ? segment.value / total : 0;
      if (fraction >= cumulative && fraction < cumulative + share) {
        match = segment;
        break;
      }
      cumulative += share;
    }

    setHovered({
      label: match.label,
      value: match.value,
      color: match.color,
      share: total > 0 ? Math.round((match.value / total) * 100) : 0,
      // Keep the popup inside the chart box near the edges.
      x: Math.min(Math.max(event.clientX - rect.left, 46), rect.width - 46),
      y: event.clientY - rect.top,
      below: event.clientY - rect.top < rect.height / 2,
    });
  }

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div
        className="relative size-36 shrink-0"
        onMouseLeave={() => setHovered(null)}
        onMouseMove={handlePointerMove}
        ref={chartRef}
      >
        <svg
          aria-label={`Sales by category, total ${formatCurrency(total)}`}
          className="size-full -rotate-90"
          role="img"
          viewBox="0 0 100 100"
        >
          <circle
            cx="50"
            cy="50"
            fill="none"
            r="39"
            stroke="#1e293b"
            strokeWidth="13"
          />
          {segments.map((category) => (
            <circle
              className="transition-[stroke-width,opacity] duration-150"
              key={category.label}
              cx="50"
              cy="50"
              fill="none"
              opacity={
                hovered && hovered.label !== category.label ? 0.35 : 1
              }
              r="39"
              stroke={category.color}
              strokeDasharray={`${category.segment} ${RING_CIRCUMFERENCE - category.segment}`}
              strokeDashoffset={-category.offset}
              strokeWidth={hovered?.label === category.label ? 15.5 : 13}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xs text-slate-400">Sales</span>
          <span className="text-sm font-bold text-white">
            {formatCurrency(total)}
          </span>
        </div>
        {hovered && (
          <div
            className="pointer-events-none absolute z-20 min-w-[86px] rounded-lg border border-slate-700 bg-[#0b0f15] px-2.5 py-1.5 shadow-xl"
            style={{
              left: hovered.x,
              top: hovered.y,
              transform: hovered.below
                ? "translate(-50%, 26%)"
                : "translate(-50%, -160%)",
            }}
          >
            <p className="flex items-center gap-1.5 text-[10px] font-medium text-slate-400">
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: hovered.color }}
              />
              {hovered.label}
            </p>
            <p className="mt-0.5 text-xs font-bold text-white">
              {formatCurrency(hovered.value)}
              <span className="ml-1 font-medium text-slate-400">
                {hovered.share}%
              </span>
            </p>
          </div>
        )}
      </div>
      <div className="w-full min-w-0 flex-1 space-y-2.5">
        {categories.map((category) => (
          <div
            className="flex items-center justify-between gap-2 text-sm"
            key={category.label}
          >
            <span className="flex min-w-0 items-center gap-2 text-slate-300">
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: category.color }}
              />
              <span className="truncate">{category.label}</span>
            </span>
            <span className="font-semibold text-white">
              {formatCurrency(category.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
});

const ActiveSessionMetrics = memo(function ActiveSessionMetrics({ session }) {
  const nowMs = useVisibleNowMs();
  return (
    <div className="text-right">
      <p className="font-mono text-sm font-semibold text-white">
        {formatElapsed(session.startedAt, nowMs)}
      </p>
      <p className="text-sm font-semibold text-emerald-400">
        Est. {formatCurrency(estimateSessionCharge(session, nowMs))}
      </p>
    </div>
  );
});

export default function DashboardPage() {
  const { revision } = useRealtime();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      api
        .get("/dashboard")
        .then(({ data: overview }) => {
          if (!active) return;
          setData(overview);
          setError("");
        })
        .catch((requestError) => {
          if (active) setError(getErrorMessage(requestError));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") refresh();
    };

    refresh();
    const poller = setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      active = false;
      clearInterval(poller);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [revision]);

  if (loading) {
    return <p className="text-sm text-slate-400">Loading lounge overview…</p>;
  }

  if (error) {
    return <ToastBridge error={error} />;
  }

  const {
    activeSessions,
    pendingOrdersCount,
    unpaidBillsCount,
    unpaidBalance,
    todaySummary,
    salesTrend = [],
  } = data;
  const totalCollectedToday =
    Number(todaySummary.cashCollected) +
    Number(todaySummary.upiCollected) +
    Number(todaySummary.cardCollected || 0);
  const maxTrend = Math.max(...salesTrend.map((d) => Number(d.total || 0)), 1);
  const categories = [
    {
      label: "Gaming",
      value: Number(todaySummary.gamingSales || 0),
      color: CATEGORY_COLORS[0],
    },
    {
      label: "Food & Snacks",
      value: Number(
        todaySummary.foodSnackSales ??
          Number(todaySummary.foodSales || 0) +
            Number(todaySummary.snackSales || 0),
      ),
      color: CATEGORY_COLORS[1],
    },
    {
      label: "Beverages",
      value: Number(todaySummary.beverageSales || 0),
      color: CATEGORY_COLORS[2],
    },
    {
      label: "Cigarettes",
      value: Number(todaySummary.cigaretteSales || 0),
      color: CATEGORY_COLORS[3],
    },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Cafe 147 Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Live operational overview for business date{" "}
            {todaySummary.businessDate}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
            to="/gaming"
          >
            <Gamepad2 size={18} />
            Start Gaming Session
          </Link>
          <Link
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#131820] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-slate-800"
            to="/orders"
          >
            <Coffee size={18} />
            Counter POS
          </Link>
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-2xl border border-slate-800 bg-[#131820] p-5">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Active Tables
            </span>
            <Gamepad2 size={20} className="text-emerald-400" />
          </div>
          <p className="mt-3 text-3xl font-bold text-white">
            {activeSessions.length}
          </p>
          <p className="mt-1 text-sm text-slate-400">Live running sessions</p>
        </article>

        <Link
          className="rounded-2xl border border-slate-800 bg-[#131820] p-5 transition hover:border-emerald-500/40 hover:bg-slate-800/60"
          to="/live-orders"
        >
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Pending Orders
            </span>
            <Coffee size={20} className="text-amber-400" />
          </div>
          <p className="mt-3 text-3xl font-bold text-white">
            {pendingOrdersCount}
          </p>
          <p className="mt-1 text-sm text-slate-400">
            Waiting in kitchen queue
          </p>
        </Link>

        <article className="rounded-2xl border border-slate-800 bg-[#131820] p-5">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Unpaid Tabs
            </span>
            <Receipt size={20} className="text-rose-400" />
          </div>
          <p className="mt-3 text-3xl font-bold text-rose-400">
            {formatCurrency(unpaidBalance)}
          </p>
          <p className="mt-1 text-sm text-slate-400">
            {unpaidBillsCount} open tab(s) awaiting settlement
          </p>
        </article>

        <article className="rounded-2xl border border-slate-800 bg-[#131820] p-5">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Collected Today
            </span>
            <Wallet size={20} className="text-emerald-400" />
          </div>
          <p className="mt-3 text-3xl font-bold text-emerald-400">
            {formatCurrency(totalCollectedToday)}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            New bills {formatCurrency(todaySummary.collectedFromTodayBills || 0)} · Old dues{" "}
            <span className="font-semibold text-amber-400">
              {formatCurrency(todaySummary.collectedFromOldDues || 0)}
            </span>
          </p>
        </article>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">
              7-Day Revenue Trend
            </h2>
            <span className="text-xs text-slate-400">IST Business Days</span>
          </div>
          <div className="flex h-44 items-end gap-3 border-b border-slate-800 pb-2">
            {salesTrend.map((day) => {
              const value = Number(day.total || 0);
              return (
                <div
                  key={day.date}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-2"
                >
                  <div className="group relative flex w-full justify-center">
                    <div
                      className="w-full max-w-10 rounded-t-lg bg-emerald-500/80 transition-colors duration-150 group-hover:bg-emerald-400"
                      style={{
                        height: `${Math.max(6, (value / maxTrend) * 120)}px`,
                      }}
                    />
                    <div className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2.5 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0b0f15] px-2.5 py-1.5 text-center opacity-0 shadow-xl transition-opacity duration-150 group-hover:opacity-100">
                      <p className="text-[10px] font-medium text-slate-400">
                        {day.date}
                      </p>
                      <p className="mt-0.5 text-xs font-bold text-emerald-400">
                        {formatCurrency(value)}
                      </p>
                      <span className="absolute left-1/2 top-full -mt-[5px] size-2 -translate-x-1/2 rotate-45 border-b border-r border-slate-700 bg-[#0b0f15]" />
                    </div>
                  </div>
                  <span className="text-xs text-slate-400">
                    {day.date.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
          <h2 className="mb-4 text-base font-semibold text-white">
            Today&apos;s Sales Breakdown
          </h2>
          <DoughnutChart
            categories={categories}
            total={Number(todaySummary.totalSales || 0)}
          />
        </section>
      </div>

      <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">
            Active Gaming Sessions
          </h2>
          <Link
            className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-400 hover:underline"
            to="/gaming"
          >
            Open Floor <ArrowRight size={15} />
          </Link>
        </div>
        {activeSessions.length === 0 ? (
          <p className="rounded-xl border border-slate-800 bg-[#0b0f15] p-6 text-center text-sm text-slate-400">
            No active gaming sessions right now.
          </p>
        ) : (
          <div className="space-y-3">
            {activeSessions.map((session) => (
              <div
                key={session.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0b0f15] px-4 py-3.5"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                      {session.gameType}
                    </span>
                    <span className="font-semibold text-white">
                      {session.resourceLabel}
                    </span>
                    {session.packageNameSnapshot && (
                      <span className="text-xs text-slate-400">
                        · {session.packageNameSnapshot}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-slate-400">
                    {session.players.map((p) => p.displayName).join(", ")}
                  </p>
                </div>
                <ActiveSessionMetrics session={session} />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
