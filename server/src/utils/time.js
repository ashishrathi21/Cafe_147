export const BUSINESS_TIME_ZONE = 'Asia/Kolkata'

const IST_OFFSET_MINUTES = 330
const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
})

function assertCutoffHour(cutoffHour) {
  if (!Number.isInteger(cutoffHour) || cutoffHour < 0 || cutoffHour > 23) {
    throw new RangeError('Business day cutoff hour must be between 0 and 23')
  }
}

function parseDateString(dateString) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString || '')) {
    throw new RangeError('Business date must use YYYY-MM-DD format')
  }
  const [year, month, day] = dateString.split('-').map(Number)
  const timestamp = Date.UTC(year, month - 1, day)
  const parsed = new Date(timestamp)
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
    throw new RangeError('Business date must be a valid calendar date')
  }
  return { year, month, day }
}

function formatDate(year, month, day) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function shiftDate(dateString, offsetDays) {
  const { year, month, day } = parseDateString(dateString)
  const shifted = new Date(Date.UTC(year, month - 1, day + offsetDays))
  return formatDate(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate())
}

function businessDateStart(dateString, cutoffHour) {
  const { year, month, day } = parseDateString(dateString)
  const instant = Date.UTC(year, month - 1, day, cutoffHour) - IST_OFFSET_MINUTES * 60_000
  return new Date(instant)
}

export function getBusinessDate(date = new Date(), cutoffHour = 0) {
  assertCutoffHour(cutoffHour)
  const parts = Object.fromEntries(dateFormatter.formatToParts(new Date(date))
    .map(({ type, value }) => [type, value]))
  const dateString = formatDate(Number(parts.year), Number(parts.month), Number(parts.day))
  return Number(parts.hour) < cutoffHour ? shiftDate(dateString, -1) : dateString
}

export function getNextIstMidnight(date = new Date()) {
  const parts = Object.fromEntries(dateFormatter.formatToParts(new Date(date))
    .map(({ type, value }) => [type, value]))
  return new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + 1)
    - IST_OFFSET_MINUTES * 60_000)
}

export function getBusinessDayBounds(dateString, cutoffHour = 0) {
  assertCutoffHour(cutoffHour)
  const targetDate = dateString || getBusinessDate(new Date(), cutoffHour)
  const { year, month, day } = parseDateString(targetDate)
  const start = businessDateStart(targetDate, cutoffHour)
  const nextDate = shiftDate(targetDate, 1)
  const end = new Date(businessDateStart(nextDate, cutoffHour).getTime() - 1)
  const businessDate = new Date(Date.UTC(year, month - 1, day))
  return { start, end, businessDate }
}

export function getBusinessPeriodBounds(period, { from, to, now = new Date(), cutoffHour = 0 } = {}) {
  const today = getBusinessDate(now, cutoffHour)
  let firstDate
  let lastDate = today

  if (period === 'today') {
    firstDate = today
  } else if (period === 'yesterday') {
    firstDate = shiftDate(today, -1)
    lastDate = firstDate
  } else if (period === 'week') {
    const { year, month, day } = parseDateString(today)
    const weekDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
    firstDate = shiftDate(today, -((weekDay + 6) % 7))
  } else if (period === 'month') {
    const { year, month } = parseDateString(today)
    firstDate = formatDate(year, month, 1)
  } else if (period === 'six-months') {
    const { year, month } = parseDateString(today)
    const firstMonth = new Date(Date.UTC(year, month - 1 - 5, 1))
    firstDate = formatDate(firstMonth.getUTCFullYear(), firstMonth.getUTCMonth() + 1, 1)
  } else if (period === 'year') {
    const { year } = parseDateString(today)
    firstDate = formatDate(year, 1, 1)
  } else if (period === 'custom' && from && to) {
    parseDateString(from)
    parseDateString(to)
    if (from > to) throw new RangeError('Custom report start date must not be after end date')
    firstDate = from
    lastDate = to
  } else {
    throw new RangeError('Select a report period or custom date range')
  }

  const start = getBusinessDayBounds(firstDate, cutoffHour).start
  const end = getBusinessDayBounds(lastDate, cutoffHour).end
  return { start, end }
}

