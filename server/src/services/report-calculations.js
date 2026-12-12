import { getItemSalesBucket, getSalesBucketLabel } from '../utils/category-type.js'
import { roundMoney, toNumber } from '../utils/money.js'

function defaultBusinessDate(date) {
  return new Date(date).toISOString().slice(0, 10)
}

function getPeriodKey(date, period, businessDateForInstant) {
  const dateKey = businessDateForInstant(date)
  return period === 'year' ? dateKey.slice(0, 7) : dateKey
}

function addToPeriod(map, periodKey, key, amount) {
  const period = map.get(periodKey) || new Map()
  period.set(key, roundMoney((period.get(key) || 0) + amount))
  map.set(periodKey, period)
}

export function getBillPaymentMethodLabel(bill) {
  const methods = [...new Set(
    bill.payments
      .filter((payment) => payment.status === 'SUCCEEDED')
      .map((payment) => payment.method),
  )].sort()
  return methods.length ? methods.join('+') : 'UNPAID'
}

export function calculateReportSummary({
  bills,
  payments,
  expenses,
  outstandingBills,
  period,
  businessDateForInstant = defaultBusinessDate,
}) {
  const sales = new Map()
  const collections = new Map()
  const expenseTotals = new Map()
  const outstandingTotals = new Map()

  for (const bill of bills) {
    if (bill.status === 'VOID') continue
    for (const item of bill.items) {
      const periodKey = getPeriodKey(item.createdAt || bill.createdAt, period, businessDateForInstant)
      addToPeriod(sales, periodKey, getItemSalesBucket(item), toNumber(item.lineTotal))
    }
  }

  for (const payment of payments) {
    if (payment.status !== 'SUCCEEDED' || payment.bill?.status === 'VOID') continue
    const periodKey = getPeriodKey(payment.createdAt, period, businessDateForInstant)
    addToPeriod(collections, periodKey, payment.method, toNumber(payment.amount))
  }

  for (const expense of expenses) {
    const periodKey = getPeriodKey(expense.spentAt, period, businessDateForInstant)
    addToPeriod(expenseTotals, periodKey, 'EXPENSES', toNumber(expense.amount))
  }

  for (const bill of outstandingBills) {
    if (bill.status === 'VOID') continue
    const periodKey = getPeriodKey(bill.createdAt, period, businessDateForInstant)
    addToPeriod(
      outstandingTotals,
      periodKey,
      'OUTSTANDING',
      Math.max(0, roundMoney(toNumber(bill.total) - toNumber(bill.amountPaid))),
    )
  }

  const periodKeys = new Set([
    ...sales.keys(),
    ...collections.keys(),
    ...expenseTotals.keys(),
    ...outstandingTotals.keys(),
  ])
  const rows = []

  for (const periodKey of [...periodKeys].sort()) {
    const salesForPeriod = sales.get(periodKey) || new Map()
    const collectionsForPeriod = collections.get(periodKey) || new Map()
    const expensesForPeriod = expenseTotals.get(periodKey)?.get('EXPENSES') || 0
    const outstandingForPeriod = outstandingTotals.get(periodKey)?.get('OUTSTANDING') || 0
    let totalSales = 0

    for (const [categoryType, amount] of [...salesForPeriod].sort(([a], [b]) => a.localeCompare(b))) {
      totalSales = roundMoney(totalSales + amount)
      rows.push({
        Period: periodKey,
        Metric: 'Sales',
        'Category Type': getSalesBucketLabel(categoryType),
        'Payment Method': '',
        Amount: amount,
      })
    }

    for (const [method, amount] of [...collectionsForPeriod].sort(([a], [b]) => a.localeCompare(b))) {
      rows.push({
        Period: periodKey,
        Metric: 'Payments',
        'Category Type': '',
        'Payment Method': method,
        Amount: amount,
      })
    }

    rows.push({
      Period: periodKey,
      Metric: 'Expenses',
      'Category Type': '',
      'Payment Method': '',
      Amount: expensesForPeriod,
    })
    rows.push({
      Period: periodKey,
      Metric: 'Operating surplus (sales less expenses)',
      'Category Type': '',
      'Payment Method': '',
      Amount: roundMoney(totalSales - expensesForPeriod),
    })
    rows.push({
      Period: periodKey,
      Metric: 'Outstanding',
      'Category Type': '',
      'Payment Method': '',
      Amount: outstandingForPeriod,
    })
  }

  return rows
}
