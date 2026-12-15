import { roundMoney, toNumber } from '../utils/money.js'
import { BUSINESS_TIME_ZONE } from '../utils/time.js'

// House default extra-player fee, used only until a gaming package configures its own rate.
export const DEFAULT_EXTRA_PLAYER_CHARGE = 50

const weekdayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: BUSINESS_TIME_ZONE,
  weekday: 'short',
})

const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: BUSINESS_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function isPeakWindow(instant, settings) {
  if (!settings?.peakHoursEnabled || !settings.peakStartTime || !settings.peakEndTime) {
    return false
  }
  const day = weekdayFormatter.format(new Date(instant)).toUpperCase().slice(0, 3)
  const weekendDays = String(settings.peakWeekendDays || 'SAT,SUN')
    .split(',')
    .map((d) => d.trim().toUpperCase())
    .filter(Boolean)
  const hhmm = timeFormatter.format(new Date(instant))
  const start = settings.peakStartTime
  const end = settings.peakEndTime
  const inTimeWindow = start <= end
    ? hhmm >= start && hhmm <= end
    : hhmm >= start || hhmm <= end

  return weekendDays.includes(day) || inTimeWindow
}

export function calculateSessionCharge(session, endedAt = new Date(), settings = {}) {
  const startedAtMs = new Date(session.startedAt).getTime()
  const endedAtMs = new Date(endedAt).getTime()
  if (!Number.isFinite(startedAtMs) || !Number.isFinite(endedAtMs)) {
    throw new RangeError('Gaming session start and end times must be valid dates')
  }

  const durationMs = Math.max(0, endedAtMs - startedAtMs)
  const elapsedMinutes = Math.ceil(durationMs / 60_000)

  // Package-based pricing (Snooker, Pool, PlayStation packages)
  if (session.packageId || (session.pricingModeSnapshot === 'FIXED' && session.allottedMinutesSnapshot)) {
    const basePrice = roundMoney(toNumber(session.fixedPriceSnapshot))
    const allottedMinutes = Number(session.allottedMinutesSnapshot || 0)
    const maxPlayers = session.maxPlayersSnapshot ? Number(session.maxPlayersSnapshot) : null
    const playerCount = Number(session.playerCount ?? session.players?.length ?? 0)
    const configuredExtraRate = roundMoney(
      toNumber(session.extraPlayerChargeSnapshot || session.package?.extraPlayerCharge || 0),
    )
    // Extra players beyond the package limit are always billed. The session snapshot
    // wins; if it was never set we fall back to the package's configured rate, then
    // finally the house default.
    const extraPlayerRate = configuredExtraRate > 0 ? configuredExtraRate : DEFAULT_EXTRA_PLAYER_CHARGE
    const rd30Allowed = settings?.rdExtraChargeOn30Min ?? true
    const isRd30 = String(session.packageNameSnapshot || '').toUpperCase().startsWith('RD')
      && allottedMinutes === 30
    const appliesExtraPlayer = maxPlayers !== null
      && !(isRd30 && !rd30Allowed)
    const extraPlayers = appliesExtraPlayer ? Math.max(0, playerCount - maxPlayers) : 0
    const extraPlayerCharge = roundMoney(extraPlayers * extraPlayerRate)

    const overtimeMinutes = allottedMinutes > 0 ? Math.max(0, elapsedMinutes - allottedMinutes) : 0
    const overtimeInterval = Number(session.overtimeIntervalSnapshot || settings?.overtimeRoundingMinutes || 15)
    const overtimeRate = roundMoney(toNumber(session.overtimeRateSnapshot || 0))
    const overtimeIntervals = overtimeMinutes > 0 && overtimeRate > 0
      ? Math.ceil(overtimeMinutes / Math.max(1, overtimeInterval))
      : 0
    const overtimeCharge = roundMoney(overtimeIntervals * overtimeRate)
    const extraChargeTotal = roundMoney(toNumber(session.extraChargeTotal || 0))
    const finalCharge = roundMoney(basePrice + extraPlayerCharge + overtimeCharge + extraChargeTotal)

    return {
      durationMs,
      elapsedMinutes,
      allottedMinutes,
      overtimeMinutes,
      overtimeIntervals,
      overtimeCharge,
      extraPlayers,
      extraPlayerRate,
      extraPlayerCharge,
      extraChargeTotal,
      billableIntervals: 1,
      billableMinutes: allottedMinutes || elapsedMinutes,
      invoiceUnitPrice: basePrice,
      invoiceBaseCharge: basePrice,
      baseCharge: basePrice,
      adjustment: roundMoney(extraPlayerCharge + overtimeCharge + extraChargeTotal),
      finalCharge,
    }
  }

  if (session.pricingModeSnapshot === 'FIXED') {
    const fixedPrice = roundMoney(toNumber(session.fixedPriceSnapshot))
    if (fixedPrice <= 0) throw new RangeError('Fixed pricing requires a positive fixed price')
    const extraChargeTotal = roundMoney(toNumber(session.extraChargeTotal || 0))
    return {
      durationMs,
      elapsedMinutes,
      billableIntervals: 1,
      billableMinutes: null,
      invoiceUnitPrice: fixedPrice,
      invoiceBaseCharge: fixedPrice,
      baseCharge: fixedPrice,
      extraChargeTotal,
      adjustment: extraChargeTotal,
      finalCharge: roundMoney(fixedPrice + extraChargeTotal),
    }
  }

  if (session.pricingModeSnapshot !== 'TIME_BASED') {
    throw new RangeError('Gaming session has an unsupported pricing mode')
  }

  const intervalMinutes = Number(session.billingIntervalMinutesSnapshot)
  const ratePerInterval = toNumber(session.ratePerIntervalSnapshot)
  if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1) {
    throw new RangeError('Time-based pricing requires a positive integer billing interval')
  }
  if (!Number.isFinite(ratePerInterval) || ratePerInterval <= 0) {
    throw new RangeError('Time-based pricing requires a positive rate')
  }

  const billableIntervals = Math.ceil(durationMs / (intervalMinutes * 60_000))
  const billableMinutes = billableIntervals * intervalMinutes
  const baseCharge = roundMoney(ratePerInterval * billableIntervals)
  const minimumCharge = session.minimumChargeSnapshot === null || session.minimumChargeSnapshot === undefined
    ? 0
    : roundMoney(toNumber(session.minimumChargeSnapshot))
  const extraChargeTotal = roundMoney(toNumber(session.extraChargeTotal || 0))
  const finalCharge = roundMoney(Math.max(baseCharge, minimumCharge) + extraChargeTotal)
  const invoiceUnitPrice = roundMoney(ratePerInterval)
  const invoiceBaseCharge = roundMoney(invoiceUnitPrice * billableIntervals)

  return {
    durationMs,
    elapsedMinutes,
    billableIntervals,
    billableMinutes,
    invoiceUnitPrice,
    invoiceBaseCharge,
    baseCharge,
    extraChargeTotal,
    adjustment: roundMoney(finalCharge - invoiceBaseCharge),
    finalCharge,
  }
}
