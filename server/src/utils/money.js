import { getBusinessDate, getBusinessDayBounds } from './time.js'

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100
}

export function toNumber(value) {
  if (value === null || value === undefined) return 0
  return Number(value)
}

export function generateReferenceCode(prefix) {
  const now = new Date()
  const [y, m, d] = getBusinessDate(now).split('-')
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase()
  const timeSuffix = String(now.getTime()).slice(-4)
  return `${prefix}-${y}${m}${d}-${timeSuffix}${rand}`
}

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)
}

export function getDayBounds(dateString) {
  return getBusinessDayBounds(dateString)
}
