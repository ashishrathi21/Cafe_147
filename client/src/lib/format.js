export function formatCurrency(value) {
  const amount = Number(value || 0)
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

export function formatDateTime(value) {
  if (!value) return '—'
  return new Date(value).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatElapsed(startedAt, nowMs = Date.now()) {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(startedAt).getTime()) / 1000))
  const hours = Math.floor(diffSec / 3600)
  const mins = Math.floor((diffSec % 3600) / 60)
  const secs = diffSec % 60
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s`
}

// House default extra-player fee, used only until a gaming package configures its own rate.
export const DEFAULT_EXTRA_PLAYER_CHARGE = 50

// Resolves the extra-player fee from a single source of truth: a session's frozen
// snapshot wins, otherwise the gaming package's configured rate is used, otherwise
// the house default applies. `source` may be a session (with its `package`) or a package.
export function resolveExtraPlayerRate(source) {
  const snapshot = Number(source?.extraPlayerChargeSnapshot || 0)
  if (snapshot > 0) return snapshot
  const configured = Number(
    source?.extraPlayerCharge || source?.package?.extraPlayerCharge || 0,
  )
  return configured > 0 ? configured : DEFAULT_EXTRA_PLAYER_CHARGE
}

export function estimateSessionCharge(session, nowMs = Date.now(), overtimeRoundingMinutes = 15) {
  const elapsedMs = Math.max(0, nowMs - new Date(session.startedAt).getTime())
  const elapsedMinutes = Math.ceil(elapsedMs / 60_000)

  if (session.packageId || (session.pricingModeSnapshot === 'FIXED' && session.allottedMinutesSnapshot)) {
    const base = Number(session.fixedPriceSnapshot || 0)
    const maxPlayers = session.maxPlayersSnapshot ? Number(session.maxPlayersSnapshot) : null
    const extraPlayerRate = resolveExtraPlayerRate(session)
    const extraPlayers = maxPlayers
      ? Math.max(0, (session.players?.length || 0) - maxPlayers)
      : 0
    const extraPlayerFee = extraPlayers * extraPlayerRate
    const allotted = Number(session.allottedMinutesSnapshot || 0)
    const overtimeMinutes = allotted > 0 ? Math.max(0, elapsedMinutes - allotted) : 0
    const otInterval = Number(session.overtimeIntervalSnapshot || overtimeRoundingMinutes || 15)
    const otRate = Number(session.overtimeRateSnapshot || 0)
    const otFee = overtimeMinutes > 0 && otRate > 0 ? Math.ceil(overtimeMinutes / otInterval) * otRate : 0
    return Math.round((base + extraPlayerFee + otFee + Number(session.extraChargeTotal || 0)) * 100) / 100
  }

  if (session.pricingModeSnapshot === 'FIXED') {
    return Math.round((Number(session.fixedPriceSnapshot || 0) + Number(session.extraChargeTotal || 0)) * 100) / 100
  }
  const interval = Number(session.billingIntervalMinutesSnapshot || 1)
  const rate = Number(session.ratePerIntervalSnapshot || 0)
  const intervals = Math.ceil(elapsedMs / (interval * 60_000))
  return Math.max(rate * intervals, Number(session.minimumChargeSnapshot || 0))
}

export function newIdempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  return `pay-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export function statusBadgeClass(status) {
  switch (status) {
    case 'ACTIVE':
    case 'PAID':
    case 'COMPLETED':
    case 'SUCCEEDED':
    case 'CLOSED':
      return 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
    case 'PARTIALLY_PAID':
    case 'PREPARING':
    case 'READY':
    case 'REOPENED':
      return 'border-amber-500/30 bg-amber-500/15 text-amber-300'
    case 'PENDING':
      return 'border-sky-500/30 bg-sky-500/15 text-sky-300'
    case 'UNPAID':
      return 'border-orange-500/30 bg-orange-500/15 text-orange-300'
    case 'CANCELLED':
    case 'VOID':
    case 'REVERSED':
      return 'border-rose-500/30 bg-rose-500/15 text-rose-300'
    default:
      return 'border-slate-600 bg-slate-800 text-slate-300'
  }
}

export function methodBadgeClass(method) {
  if (method === 'UPI') return 'border-blue-500/30 bg-blue-500/15 text-blue-300'
  if (method === 'CREDIT_CARD') return 'border-fuchsia-500/30 bg-fuchsia-500/15 text-fuchsia-300'
  if (method === 'CASH') return 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
  return 'border-amber-500/30 bg-amber-500/15 text-amber-300'
}
