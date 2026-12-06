import { roundMoney, toNumber } from '../utils/money.js'

export function calculateSessionCharge(session, endedAt = new Date()) {
  const startedAtMs = new Date(session.startedAt).getTime()
  const endedAtMs = new Date(endedAt).getTime()
  if (!Number.isFinite(startedAtMs) || !Number.isFinite(endedAtMs)) {
    throw new RangeError('Gaming session start and end times must be valid dates')
  }

  const durationMs = Math.max(0, endedAtMs - startedAtMs)

  if (session.pricingModeSnapshot === 'FIXED') {
    const fixedPrice = roundMoney(toNumber(session.fixedPriceSnapshot))
    if (fixedPrice <= 0) throw new RangeError('Fixed pricing requires a positive fixed price')
    return {
      durationMs,
      billableIntervals: 1,
      billableMinutes: null,
      invoiceUnitPrice: fixedPrice,
      invoiceBaseCharge: fixedPrice,
      baseCharge: fixedPrice,
      adjustment: 0,
      finalCharge: fixedPrice,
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
  const finalCharge = roundMoney(Math.max(baseCharge, minimumCharge))
  const invoiceUnitPrice = roundMoney(ratePerInterval)
  const invoiceBaseCharge = roundMoney(invoiceUnitPrice * billableIntervals)

  return {
    durationMs,
    billableIntervals,
    billableMinutes,
    invoiceUnitPrice,
    invoiceBaseCharge,
    baseCharge,
    adjustment: roundMoney(finalCharge - invoiceBaseCharge),
    finalCharge,
  }
}
