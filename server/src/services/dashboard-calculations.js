import { getBusinessDate } from '../utils/time.js'
import { roundMoney, toNumber } from '../utils/money.js'

function shiftDate(dateString, offsetDays) {
  const date = new Date(`${dateString}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + offsetDays)
  return date.toISOString().slice(0, 10)
}

export function buildSalesTrend(items, businessDate, cutoffHour) {
  const dates = Array.from({ length: 7 }, (_, index) => shiftDate(businessDate, index - 6))
  const totals = new Map(dates.map((date) => [date, 0]))

  for (const item of items) {
    const date = getBusinessDate(item.createdAt, cutoffHour)
    if (totals.has(date)) {
      totals.set(date, roundMoney(totals.get(date) + toNumber(item.lineTotal)))
    }
  }

  return dates.map((date) => ({ date, total: totals.get(date) }))
}
