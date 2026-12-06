import XLSX from 'xlsx'
import { prisma } from '../config/database.js'
import { HttpError } from '../utils/http-error.js'
import { roundMoney, toNumber } from '../utils/money.js'
import { getItemCategoryType } from '../utils/category-type.js'
import { calculateReportSummary, getBillPaymentMethodLabel } from './report-calculations.js'

function periodBounds(period, from, to) {
  const now = new Date()
  let start
  let end = new Date(now)
  if (period === 'today' || period === 'yesterday') {
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (period === 'yesterday' ? -1 : 0))
    start = new Date(target.getFullYear(), target.getMonth(), target.getDate())
    end = new Date(target.getFullYear(), target.getMonth(), target.getDate(), 23, 59, 59, 999)
  } else if (period === 'week') {
    start = new Date(now)
    start.setDate(now.getDate() - ((now.getDay() + 6) % 7))
    start.setHours(0, 0, 0, 0)
  } else if (period === 'month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1)
  } else if (period === 'six-months') {
    start = new Date(now.getFullYear(), now.getMonth() - 5, 1)
  } else if (period === 'year') {
    start = new Date(now.getFullYear(), 0, 1)
  } else if (from && to) {
    start = new Date(`${from}T00:00:00.000Z`)
    end = new Date(`${to}T23:59:59.999Z`)
  } else {
    throw new HttpError(400, 'Select a report period or custom date range')
  }
  if (period !== 'custom' && period !== 'range' && period !== 'today' && period !== 'yesterday') {
    end.setHours(23, 59, 59, 999)
  }
  return { start, end }
}

function salesDetailRows(bills, categoryFilter) {
  return bills.flatMap((bill) => bill.items
    .filter((item) => !categoryFilter || getItemCategoryType(item).toLowerCase() === categoryFilter)
    .map((item) => {
      const payerNames = item.billPayer
        ? [item.billPayer.name]
        : item.payerShares.map((share) => share.billPayer.name)
      return {
        Date: item.createdAt,
        'Transaction / Bill Number': bill.billNumber,
        Category: item.type === 'GAMING' ? 'Gaming' : item.product?.category?.name || 'Other',
        'Category Type': getItemCategoryType(item),
        Description: item.description,
        Amount: toNumber(item.lineTotal),
        'Payment Method': getBillPaymentMethodLabel(bill),
        'Payer / Customer': payerNames.join(', ') || bill.order?.reference || bill.payers.map((payer) => payer.name).join(', '),
        'Staff Member': bill.createdBy?.name || '',
        'Payment Status': bill.status,
      }
    }))
}

function paymentRows(payments) {
  return payments.map((payment) => ({
    Date: payment.createdAt,
    'Transaction / Bill Number': payment.bill.billNumber,
    'Payer Name': payment.billPayer?.name || 'Unassigned',
    'Payment Method': payment.method,
    Amount: toNumber(payment.amount),
    Status: payment.status,
    'Reference / Reversal Reason': payment.reversalReason || payment.reference || '',
    'Received By': payment.receivedBy.name,
  }))
}

function voidAndReversalRows(voidBills, reversedPayments) {
  return [
    ...voidBills.map((bill) => ({
      Date: bill.createdAt,
      'Record Type': 'VOID BILL',
      'Transaction / Bill Number': bill.billNumber,
      'Payer Name': bill.payers.map((payer) => payer.name).join(', '),
      'Payment Method': '',
      Amount: toNumber(bill.total),
      Status: bill.status,
      Reason: 'Voided bill',
    })),
    ...reversedPayments.map((payment) => ({
      Date: payment.reversedAt || payment.createdAt,
      'Record Type': 'REVERSED PAYMENT',
      'Transaction / Bill Number': payment.bill.billNumber,
      'Payer Name': payment.billPayer?.name || 'Unassigned',
      'Payment Method': payment.method,
      Amount: toNumber(payment.amount),
      Status: payment.status,
      Reason: payment.reversalReason || '',
    })),
  ]
}

function expenseDetailRows(expenses) {
  return expenses.map((expense) => ({
    Date: expense.spentAt,
    'Transaction / Bill Number': expense.id,
    Category: expense.category.name,
    Description: expense.description,
    Amount: toNumber(expense.amount),
    'Payment Method': expense.method,
    'Payer / Customer': '',
    'Staff Member': expense.createdBy.name,
    'Payment Status': 'RECORDED',
  }))
}

function closingDetailRows(closings) {
  return closings.flatMap((closing) => [
    { Date: closing.businessDate, 'Transaction / Bill Number': closing.id, Category: 'Day Closing', Description: 'Sales', Amount: toNumber(closing.totalSales), 'Payment Method': '', 'Payer / Customer': '', 'Staff Member': closing.closedBy.name, 'Payment Status': 'CLOSED' },
    { Date: closing.businessDate, 'Transaction / Bill Number': closing.id, Category: 'Day Closing', Description: 'Cash collected', Amount: toNumber(closing.cashCollected), 'Payment Method': 'CASH', 'Payer / Customer': '', 'Staff Member': closing.closedBy.name, 'Payment Status': 'CLOSED' },
    { Date: closing.businessDate, 'Transaction / Bill Number': closing.id, Category: 'Day Closing', Description: 'UPI collected', Amount: toNumber(closing.upiCollected), 'Payment Method': 'UPI', 'Payer / Customer': '', 'Staff Member': closing.closedBy.name, 'Payment Status': 'CLOSED' },
    { Date: closing.businessDate, 'Transaction / Bill Number': closing.id, Category: 'Day Closing', Description: 'Credit card collected', Amount: toNumber(closing.cardCollected), 'Payment Method': 'CREDIT_CARD', 'Payer / Customer': '', 'Staff Member': closing.closedBy.name, 'Payment Status': 'CLOSED' },
    { Date: closing.businessDate, 'Transaction / Bill Number': closing.id, Category: 'Day Closing', Description: 'Cash difference', Amount: toNumber(closing.cashDifference), 'Payment Method': 'CASH', 'Payer / Customer': '', 'Staff Member': closing.closedBy.name, 'Payment Status': 'CLOSED' },
  ])
}

export async function generateReport({ category, period, from, to, format }) {
  const allowed = ['overall', 'gaming', 'food', 'beverage', 'cigarette', 'other', 'expense', 'payment', 'outstanding', 'inventory', 'closing']
  if (!allowed.includes(category)) throw new HttpError(400, 'Unknown report category')
  const { start, end } = periodBounds(period, from, to)
  const dateRange = { gte: start, lte: end }

  const [bills, outstandingBills, payments, reversedPayments, expenses, voidBills] = await Promise.all([
    prisma.bill.findMany({
      where: { status: { not: 'VOID' }, items: { some: { createdAt: dateRange } } },
      include: {
        items: {
          where: { createdAt: dateRange },
          include: {
            product: { include: { category: true } },
            billPayer: true,
            payerShares: { include: { billPayer: true } },
          },
        },
        payers: true,
        payments: { where: { status: 'SUCCEEDED' }, select: { method: true, status: true } },
        order: { select: { reference: true } },
        createdBy: { select: { name: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.bill.findMany({
      where: { status: { in: ['UNPAID', 'PARTIALLY_PAID'] }, createdAt: dateRange },
      include: { payers: true, createdBy: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.payment.findMany({
      where: { createdAt: dateRange },
      include: {
        bill: { select: { billNumber: true, status: true } },
        billPayer: { select: { name: true } },
        receivedBy: { select: { name: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.payment.findMany({
      where: {
        status: 'REVERSED',
        OR: [{ createdAt: dateRange }, { reversedAt: dateRange }],
      },
      include: {
        bill: { select: { billNumber: true } },
        billPayer: { select: { name: true } },
      },
      orderBy: { reversedAt: 'asc' },
    }),
    prisma.expense.findMany({
      where: { spentAt: dateRange },
      include: { category: true, createdBy: { select: { name: true } } },
      orderBy: { spentAt: 'asc' },
    }),
    prisma.bill.findMany({
      where: { status: 'VOID', createdAt: dateRange },
      include: { payers: true },
      orderBy: { createdAt: 'asc' },
    }),
  ])

  const summaryRows = calculateReportSummary({
    bills,
    payments,
    expenses,
    outstandingBills,
    period,
  })
  const exceptions = voidAndReversalRows(voidBills, reversedPayments)
  let detailRows

  if (category === 'expense') {
    detailRows = expenseDetailRows(expenses)
  } else if (category === 'payment') {
    detailRows = paymentRows(payments)
  } else if (category === 'outstanding') {
    detailRows = outstandingBills.map((bill) => ({
      Date: bill.createdAt,
      'Transaction / Bill Number': bill.billNumber,
      Category: bill.source,
      Description: 'Outstanding balance',
      Amount: roundMoney(toNumber(bill.total) - toNumber(bill.amountPaid)),
      'Payment Method': '',
      'Payer / Customer': bill.payers.map((payer) => payer.name).join(', '),
      'Staff Member': bill.createdBy.name,
      'Payment Status': bill.status,
    }))
  } else if (category === 'inventory') {
    const products = await prisma.product.findMany({
      include: { category: true },
      orderBy: [{ category: { name: 'asc' } }, { name: 'asc' }],
    })
    detailRows = products.map((product) => ({
      Date: product.updatedAt,
      'Transaction / Bill Number': product.sku || product.id,
      Category: product.category.name,
      'Category Type': product.category.type,
      Description: product.name,
      Amount: toNumber(product.price),
      'Payment Method': '',
      'Payer / Customer': '',
      'Staff Member': '',
      'Payment Status': `${product.stockQuantity} in stock${product.stockQuantity <= product.lowStockThreshold ? ' - LOW STOCK' : ''}`,
    }))
  } else if (category === 'closing') {
    const closings = await prisma.dayClosing.findMany({
      where: { businessDate: dateRange },
      include: { closedBy: { select: { name: true } } },
      orderBy: { businessDate: 'asc' },
    })
    detailRows = closingDetailRows(closings)
  } else {
    detailRows = salesDetailRows(bills, category === 'overall' ? null : category)
  }

  const csvDetailRows = format === 'csv' ? [...detailRows, ...exceptions] : detailRows
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(summaryRows), 'Summary')
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(detailRows), 'Sales Detail')
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(paymentRows(payments)), 'Payments')
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(exceptions), 'Voids & Reversals')

  const normalizedFormat = format === 'csv' ? 'csv' : 'xlsx'
  if (normalizedFormat === 'csv') {
    const csvWorkbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(csvWorkbook, XLSX.utils.json_to_sheet(csvDetailRows), 'Sales Detail')
    return {
      buffer: XLSX.write(csvWorkbook, { bookType: 'csv', type: 'buffer' }),
      filename: `cafe147-${category}-${new Date().toISOString().slice(0, 10)}.csv`,
      mimeType: 'text/csv; charset=utf-8',
    }
  }

  return {
    buffer: XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' }),
    filename: `cafe147-${category}-${new Date().toISOString().slice(0, 10)}.xlsx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }
}
