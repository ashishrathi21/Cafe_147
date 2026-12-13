import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  Coffee,
  Gamepad2,
  LayoutDashboard,
  LayoutList,
  LogOut,
  Menu,
  QrCode,
  Receipt,
  Settings,
  Users,
  UserRound,
  Wallet,
  X,
  UtensilsCrossed,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { ToastBridge, toast } from "../lib/toast";
import OfflineBanner from "./OfflineBanner";
import { useVisibleNowMs } from "../hooks/useVisibleNowMs";
import { useAuth } from "../features/auth/AuthContext";
import { api, getErrorMessage } from "../features/auth/api";
import { formatCurrency } from "../lib/format";
import { canAccessPath, roleLabel } from "../lib/permissions";
import { useRealtime } from "../realtime/SocketProvider";
import cafeLogo from "../assets/Cafe_Logo.jpg";

const NAV_GROUPS = [
  {
    id: "operations",
    label: "Operations",
    items: [
      { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
      { to: "/gaming", label: "Game Sessions", icon: Gamepad2 },
      { to: "/orders", label: "Counter / POS", icon: Coffee },
      {
        to: "/live-orders",
        label: "Live Orders",
        icon: LayoutList,
        badge: "pendingOrdersCount",
      },
      { to: "/qr-management", label: "QR Management", icon: QrCode },
      { to: "/catalog", label: "Menu Management", icon: UtensilsCrossed },
    ],
  },
  {
    id: "finance",
    label: "Finance",
    items: [
      {
        to: "/bills",
        label: "Invoices & Billing",
        icon: Receipt,
        badge: "unpaidBillsCount",
      },
      { to: "/ledger", label: "Ledger", icon: BookOpen },
      { to: "/finance", label: "Expenses", icon: Wallet },
      { to: "/day-closing", label: "Day Closing", icon: CalendarCheck },
      { to: "/reports", label: "Reports", icon: BarChart3 },
    ],
  },
  {
    id: "admin",
    label: "Admin",
    items: [
      { to: "/team", label: "Staff Management", icon: Users },
      { to: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

export default function AppShell() {
  const { user, logout } = useAuth();
  const { revision } = useRealtime();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [overview, setOverview] = useState(null);
  const nowMs = useVisibleNowMs(1000);
  const alertedOvertimeIdsRef = useRef(new Set());

  const overtimeSessions = (overview?.activeSessions || []).filter((session) => {
    const allotted = Number(session.allottedMinutesSnapshot || 0);
    if (!allotted || !session.startedAt) return false;
    const elapsedSeconds = Math.max(
      0,
      Math.floor((nowMs - new Date(session.startedAt).getTime()) / 1000),
    );
    return allotted * 60 - elapsedSeconds <= 0;
  });

  useEffect(() => {
    const activeIds = new Set(
      (overview?.activeSessions || []).map((session) => session.id),
    );
    for (const id of [...alertedOvertimeIdsRef.current]) {
      if (!activeIds.has(id)) {
        alertedOvertimeIdsRef.current.delete(id);
      }
    }
    for (const session of overtimeSessions) {
      if (!alertedOvertimeIdsRef.current.has(session.id)) {
        alertedOvertimeIdsRef.current.add(session.id);
        toast.warning(
          `Time up: ${session.resourceLabel} has reached 00:00`,
          { duration: 8000 },
        );
      }
    }
  }, [overview?.activeSessions, overtimeSessions]);

  const visibleNavGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => canAccessPath(user?.role, item.to)),
  })).filter((group) => group.items.length > 0);
  const businessDateLabel = new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date());

  useEffect(() => {
    let active = true;
    async function refreshOverview() {
      if (document.visibilityState !== "visible") return;
      try {
        const { data } = await api.get("/dashboard");
        if (active) setOverview(data);
      } catch {
        // Silent background refresh
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") refreshOverview();
    }

    refreshOverview();
    const timer = setInterval(refreshOverview, 30_000);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [revision]);

  async function handleLogout() {
    setError("");
    setSubmitting(true);
    try {
      await logout();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="app-page-surface min-h-screen text-slate-100 lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[264px] flex-col justify-between border-r border-slate-800 bg-[#10151d] px-2 py-2 transition-transform lg:sticky lg:top-0 lg:h-screen lg:self-start lg:w-auto lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <Link
              className="flex items-center gap-3 "
              onClick={() => setMobileOpen(false)}
              to="/"
            >
              <img
                alt="Cafe 147"
                className="size-10 shrink-0 rounded-xl object-cover"
                src={cafeLogo}
              />
              <div className="min-w-0">
                <p className="truncate font-display text-base font-bold tracking-tight text-white">
                  Cafe 147
                </p>
                <p className="truncate text-xs text-slate-400">
                  Gaming Lounge & POS
                </p>
              </div>
            </Link>
            <button
              aria-label="Close navigation"
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
              onClick={() => setMobileOpen(false)}
              type="button"
            >
              <X size={20} />
            </button>
          </div>

          <nav
            aria-label="Main navigation"
            className="app-sidebar-nav mt-4 flex-1 space-y-5 overflow-y-auto pr-1"
          >
            {overtimeSessions.length > 0 && (
              <Link
                className="sidebar-overtime-alert flex items-start gap-2.5 rounded-xl border-2 px-3 py-2.5 text-xs font-bold transition"
                onClick={() => setMobileOpen(false)}
                to="/gaming"
              >
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <span className="min-w-0">
                  <span className="block uppercase tracking-wide">
                    Time Up ({overtimeSessions.length})
                  </span>
                  <span className="mt-0.5 block truncate font-medium opacity-90">
                    {overtimeSessions
                      .map((session) => session.resourceLabel)
                      .join(", ")}
                  </span>
                </span>
              </Link>
            )}
            {visibleNavGroups.map((group) => (
              <section
                aria-labelledby={`nav-group-${group.id}`}
                className="space-y-1"
                key={group.id}
              >
                <h2
                  className="app-nav-group-title"
                  id={`nav-group-${group.id}`}
                >
                  {group.label}
                </h2>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      end={item.end}
                      onClick={() => setMobileOpen(false)}
                      to={item.to}
                      className={({ isActive }) =>
                        `flex min-h-10.5 items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                          isActive
                            ? "app-nav-link-active bg-emerald-500/15 text-emerald-400"
                            : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
                        }`
                      }
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <Icon size={18} className="shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.to === "/gaming" && overtimeSessions.length > 0 ? (
                        <span className="min-w-6 animate-pulse rounded-full bg-rose-600 px-2 py-0.5 text-center text-xs font-bold text-white">
                          {overtimeSessions.length}
                        </span>
                      ) : (
                        item.badge &&
                        overview?.[item.badge] > 0 && (
                          <span className="min-w-6 rounded-full bg-amber-500/20 px-2 py-0.5 text-center text-xs font-semibold text-amber-300">
                            {overview[item.badge]}
                          </span>
                        )
                      )}
                    </NavLink>
                  );
                })}
              </section>
            ))}
          </nav>
        </div>

        <div className="app-sidebar-account mt-4 border-t border-slate-800 pt-4">
          <NavLink
            className="mb-3 flex min-h-10 items-center gap-2.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
            onClick={() => setMobileOpen(false)}
            to="/account"
          >
            <UserRound size={17} />
            <span>My Account</span>
          </NavLink>

          <Link
            className="mb-3 flex min-h-10 items-center gap-2.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-emerald-400 transition hover:bg-slate-800"
            target="_blank"
            to="/qr-order?table=TBL-01"
          >
            <QrCode size={17} />
            <span>Preview QR Menu</span>
          </Link>

          <div className="mb-3 flex items-center gap-3 px-1">
            <div className="grid size-9 shrink-0 place-items-center rounded-full bg-slate-800 text-sm font-bold text-emerald-400">
              {user?.name?.slice(0, 1)?.toUpperCase() || "S"}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">
                {user?.name}
              </p>
              <p className="truncate text-xs text-slate-400">
                {roleLabel(user?.role)}
              </p>
            </div>
          </div>

          <button
            className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-60"
            disabled={submitting}
            onClick={handleLogout}
            type="button"
          >
            <LogOut size={16} />
            <span>{submitting ? "Signing out…" : "Sign out"}</span>
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <button
          aria-label="Dismiss navigation overlay"
          className="fixed inset-0 z-30 bg-black/70 lg:hidden"
          onClick={() => setMobileOpen(false)}
          type="button"
        />
      )}

      <div className="flex min-w-0 flex-col">
        <OfflineBanner />
        <header className="sticky top-0 z-20 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#10151d]/95 px-4 py-3 backdrop-blur sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              aria-label="Open navigation"
              className="rounded-xl border border-slate-700 bg-slate-900 p-2 text-slate-300 lg:hidden"
              onClick={() => setMobileOpen(true)}
              type="button"
            >
              <Menu size={20} />
            </button>
            <div className="flex items-center gap-2 text-sm font-medium text-slate-300">
              <CalendarDays size={16} className="text-emerald-400" />
              <span>{businessDateLabel}</span>
            </div>
            <span className="hidden h-5 border-l border-slate-800 sm:block" />
            <div className="hidden items-center gap-2 text-sm text-slate-400 sm:flex">
              <span>
                Staff:{" "}
                <strong className="font-semibold text-white">
                  {user?.name}
                </strong>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              className={`shrink-0 rounded-full border px-4 py-1.5 text-sm font-semibold transition ${
                Number(overview?.unpaidBalance) > 0
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                  : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
              }`}
              to="/bills"
            >
              Outstanding:{" "}
              {overview ? formatCurrency(overview.unpaidBalance) : "—"}
            </Link>

            <div className="app-compact-profile group relative">
              <button
                aria-label={`Profile options for ${user?.name || "staff"}`}
                className="grid size-10 place-items-center rounded-full border border-slate-700 bg-slate-900 text-emerald-400 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-emerald-500"
                type="button"
              >
                <UserRound size={19} />
              </button>
              <div className="pointer-events-none invisible absolute right-0 top-full z-50 min-w-44 pt-2 opacity-0 transition group-hover:pointer-events-auto group-hover:visible group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:visible group-focus-within:opacity-100">
                <div className="rounded-xl border border-slate-700 bg-[#10151d] p-2 shadow-xl">
                  
                  <p className="truncate px-2 py-1.5 text-sm font-medium text-white">
                    {user?.name || "Staff"}
                  </p>
                  <button
                    className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-60"
                    disabled={submitting}
                    onClick={handleLogout}
                    type="button"
                  >
                    <LogOut size={16} />
                    <span>{submitting ? "Signing out…" : "Sign out"}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-2 py-2 sm:px-4 sm:py-4">
          <ToastBridge error={error} />
          <Outlet />
        </main>
      </div>
    </div>
  );
}
