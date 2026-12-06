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

export function formatDuration(startedAt, endedAt = Date.now()) {
  const startMs = new Date(startedAt).getTime()
  const endMs = new Date(endedAt).getTime()
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return '—'

  const totalSeconds = Math.floor(Math.max(0, endMs - startMs) / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`
  return `${minutes}m ${String(seconds).padStart(2, '0')}s`
}

export function formatPricingSnapshot(session) {
  if (session.pricingModeSnapshot === 'FIXED') {
    return `Fixed · ${formatCurrency(session.fixedPriceSnapshot)} / session`
  }
  const interval = Number(session.billingIntervalMinutesSnapshot)
  const intervalLabel = interval === 1 ? 'minute' : interval === 60 ? 'hour' : `${interval} min`
  const minimum = session.minimumChargeSnapshot === null || session.minimumChargeSnapshot === undefined
    ? ''
    : ` · minimum ${formatCurrency(session.minimumChargeSnapshot)}`
  return `Time based · ${formatCurrency(session.ratePerIntervalSnapshot)} / ${intervalLabel}${minimum}`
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
      return 'bg-emerald-50 text-emerald-700 border-emerald-200'
    case 'PARTIALLY_PAID':
    case 'PREPARING':
    case 'READY':
      return 'bg-amber-50 text-amber-800 border-amber-200'
    case 'PENDING':
    case 'UNPAID':
      return 'bg-sky-50 text-sky-700 border-sky-200'
    case 'CANCELLED':
    case 'VOID':
    case 'REVERSED':
      return 'bg-rose-50 text-rose-700 border-rose-200'
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200'
  }
}
