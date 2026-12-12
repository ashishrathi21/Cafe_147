import { useEffect, useSyncExternalStore } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";

// Toast accents are applied with inline styles so the project-wide light-theme
// overrides in index.css (which force `!important` on many Tailwind color
// classes) cannot repaint the notification cards.
const TOAST_STYLES = {
  success: {
    Icon: CheckCircle2,
    accent: "#16a34a",
    bar: "#22c55e",
    filled: true,
  },
  error: { Icon: XCircle, accent: "#dc2626", bar: "#ef4444", filled: true },
  warning: {
    Icon: AlertTriangle,
    accent: "#f59e0b",
    bar: "#fbbf24",
    filled: false,
  },
  info: { Icon: Info, accent: "#2563eb", bar: "#3b82f6", filled: true },
};

let counter = 0;
let toasts = [];
const subscribers = new Set();
const timers = new Map();

function emitChange() {
  for (const subscriber of subscribers) subscriber();
}

function subscribe(subscriber) {
  subscribers.add(subscriber);
  return () => subscribers.delete(subscriber);
}

function getSnapshot() {
  return toasts;
}

// eslint-disable-next-line react-refresh/only-export-components
export function dismissToast(id) {
  const timer = timers.get(id);
  if (timer) {
    clearTimeout(timer);
    timers.delete(id);
  }
  let marked = false;
  toasts = toasts.map((item) => {
    if (item.id === id && !item.closing) {
      marked = true;
      return { ...item, closing: true };
    }
    return item;
  });
  if (!marked) return;
  emitChange();
  setTimeout(() => {
    toasts = toasts.filter((item) => item.id !== id);
    emitChange();
  }, 180);
}

function pushToast(type, message, options = {}) {
  if (!message) return null;
  const id = options.id || `toast-${++counter}`;
  const duration = options.duration ?? (type === "error" ? 6000 : 4000);
  toasts = [
    ...toasts,
    { id, type, message, description: options.description || "", duration },
  ];
  emitChange();
  if (duration > 0) {
    timers.set(
      id,
      setTimeout(() => dismissToast(id), duration),
    );
  }
  return id;
}

// eslint-disable-next-line react-refresh/only-export-components
export const toast = {
  success: (message, options) => pushToast("success", message, options),
  error: (message, options) => pushToast("error", message, options),
  warning: (message, options) => pushToast("warning", message, options),
  info: (message, options) => pushToast("info", message, options),
  dismiss: dismissToast,
};

function ToastCard({ item }) {
  const style = TOAST_STYLES[item.type] || TOAST_STYLES.info;
  const { Icon } = style;
  return (
    <div
      className="pointer-events-auto relative w-full overflow-hidden rounded-xl"
      role={item.type === "error" ? "alert" : "status"}
      style={{
        backgroundColor: "#ffffff",
        boxShadow: "0 10px 30px rgba(15, 23, 42, 0.14)",
        animation: item.closing
          ? "toastOut 180ms ease-in forwards"
          : "toastIn 200ms ease-out",
      }}
    >
      <div className="flex items-start gap-3 px-4 py-3.5 pr-11">
        <span
          className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full"
          style={style.filled ? { backgroundColor: style.accent } : undefined}
        >
          <Icon
            size={16}
            strokeWidth={2.75}
            style={{ color: style.filled ? "#ffffff" : style.accent }}
          />
        </span>
        <div className="min-w-0 flex-1">
          <p
            className="text-sm font-medium leading-snug"
            style={{ color: "#374151" }}
          >
            {item.message}
          </p>
          {item.description && (
            <p
              className="mt-1 text-xs leading-snug"
              style={{ color: "#6b7280" }}
            >
              {item.description}
            </p>
          )}
        </div>
      </div>
      <button
        aria-label="Dismiss notification"
        className="absolute right-2 top-2 grid size-6 place-items-center rounded-full transition"
        onClick={() => dismissToast(item.id)}
        style={{ color: "#9ca3af" }}
        type="button"
      >
        <X size={15} strokeWidth={2.5} />
      </button>
      <div
        className="absolute inset-x-0 bottom-0 h-1"
        style={{ backgroundColor: "#f1f5f9" }}
      >
        <div
          className="h-full"
          style={{
            backgroundColor: style.bar,
            animation: `toastProgress ${item.duration}ms linear forwards`,
            animationPlayState: item.closing ? "paused" : "running",
          }}
        />
      </div>
    </div>
  );
}

export function Toaster() {
  const items = useSyncExternalStore(subscribe, getSnapshot);
  if (!items.length) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[9999] flex flex-col items-center gap-2.5 px-4">
      {items.map((item) => (
        <div className="w-full max-w-md" key={item.id}>
          <ToastCard item={item} />
        </div>
      ))}
    </div>
  );
}

// Bridges legacy per-page `error`/`notice` state to toasts. Pages keep their
// existing state logic; mounting this once replaces the old inline banners.
export function ToastBridge({ error, notice, warning }) {
  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);
  useEffect(() => {
    if (notice) toast.success(notice);
  }, [notice]);
  useEffect(() => {
    if (warning) toast.warning(warning);
  }, [warning]);
  return null;
}
