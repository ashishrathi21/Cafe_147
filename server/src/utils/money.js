export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100
}

export function toNumber(value) {
  if (value === null || value === undefined) return 0
  return Number(value)
}

export function generateReferenceCode(prefix) {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase()
  const timeSuffix = String(now.getTime()).slice(-4)
  return `${prefix}-${y}${m}${d}-${timeSuffix}${rand}`
}

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)
}

export function getDayBounds(dateString) {
  const target = dateString ? new Date(`${dateString}T00:00:00.000Z`) : new Date()
  const year = target.getUTCFullYear()
  const month = target.getUTCMonth()
  const day = target.getUTCDate()
  const start = new Date(Date.UTC(year, month, day, 0, 0, 0, 0))
  const end = new Date(Date.UTC(year, month, day, 23, 59, 59, 999))
  return { start, end, businessDate: start }
}
