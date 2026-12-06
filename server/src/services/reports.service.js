import XLSX from 'xlsx'
import { prisma } from '../config/database.js'
import { HttpError } from '../utils/http-error.js'
import { roundMoney, toNumber } from '../utils/money.js'

function periodBounds(period, from, to) {
  const now = new Date()
  let start
  let end = new Date(now)
  if (period === 'today') {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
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
  end = new Date(end)
  end.setHours(23, 59, 59, 999)
  return { start, end }
}

function categoryName(product) {
  return (product?.category?.name || '').toLowerCase()
}

function billRows(bills, categoryFilter) {
  return bills.flatMap((bill) => bill.items
    .filter((item) => {
      if (!categoryFilter) return true
      if (categoryFilter === 'gaming') return item.type === 'GAMING'
      if (categoryFilter === 'food') return item.type === 'PRODUCT' && !['beverage', 'drink', 'cigarette', 'smoke'].some((word) => categoryName(item.product).includes(word))
      if (categoryFilter === 'beverage') return item.type === 'PRODUCT' && ['beverage', 'drink'].some((word) => categoryName(item.product).includes(word))
      if (categoryFilter === 'cigarette') return item.type === 'PRODUCT' && ['cigarette', 'smoke'].some((word) => categoryName(item.product).includes(word))
      return true
    })
    .map((item) => ({
      Date: bill.createdAt,
      'Transaction / Bill Number': bill.billNumber,
      Category: categoryFilter || (item.type === 'GAMING' ? 'Gaming' : item.product?.category?.name || 'Sale'),
      Description: item.description,
      Amount: toNumber(item.lineTotal),
      'Payment Method': '',
      'Payer / Customer': bill.payers.map((payer) => payer.name).join(', ') || bill.order?.reference || '',
      'Staff Member': bill.createdBy?.name || '',
      'Payment Status': bill.status,
    })))
}

export async function generateReport({ category, period, from, to, format }) {
  const allowed = ['overall', 'gaming', 'food', 'beverage', 'cigarette', 'expense', 'payment', 'outstanding', 'inventory', 'closing']
  if (!allowed.includes(category)) throw new HttpError(400, 'Unknown report category')
  const { start, end } = periodBounds(period, from, to)
  let rows = []

  if (category === 'expense') {
    const expenses = await prisma.expense.findMany({
      where: { spentAt: { gte: start, lte: end } },
      include: { category: true, createdBy: { select: { name: true } } },
      orderBy: { spentAt: 'asc' },
    })
    rows = expenses.map((expense) => ({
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
  } else if (category === 'payment') {
    const payments = await prisma.payment.findMany({
      where: { createdAt: { gte: start, lte: end } },
      include: { bill: { select: { billNumber: true } }, receivedBy: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
    })
    rows = payments.map((payment) => ({
      Date: payment.createdAt,
      'Transaction / Bill Number': payment.bill.billNumber,
      Category: 'Payment Collection',
      Description: payment.status === 'REVERSED' ? `Reversed: ${payment.reversalReason || ''}` : 'Payment received',
      Amount: toNumber(payment.amount),
      'Payment Method': payment.method,
      'Payer / Customer': '',
      'Staff Member': payment.receivedBy.name,
      'Payment Status': payment.status,
    }))
  } else if (category === 'outstanding') {
    const bills = await prisma.bill.findMany({
      where: { status: { in: ['UNPAID', 'PARTIALLY_PAID'] }, createdAt: { gte: start, lte: end } },
      include: { payers: true, createdBy: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
    })
    rows = bills.map((bill) => ({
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
    rows = products.map((product) => ({
      Date: product.updatedAt,
      'Transaction / Bill Number': product.sku || product.id,
      Category: product.category.name,
      Description: product.name,
      Amount: toNumber(product.price),
      'Payment Method': '',
      'Payer / Customer': '',
      'Staff Member': '',
      'Payment Status': `${product.stockQuantity} in stock${product.stockQuantity <= product.lowStockThreshold ? ' - LOW STOCK' : ''}`,
    }))
  } else if (category === 'closing') {
    const closings = await prisma.dayClosing.findMany({
      where: { businessDate: { gte: start, lte: end } },
      include: { closedBy: { select: { name: true } } },
      orderBy: { businessDate: 'asc' },
    })
    rows = closings.flatMap((closing) => [
      { Date: closing.businessDate, 'Transaction / Bill Number': closing.id, Category: 'Day Closing', Description: 'Sales', Amount: toNumber(closing.totalSales), 'Payment Method': '', 'Payer / Customer': '', 'Staff Member': closing.closedBy.name, 'Payment Status': 'CLOSED' },
      { Date: closing.businessDate, 'Transaction / Bill Number': closing.id, Category: 'Day Closing', Description: 'Cash collected', Amount: toNumber(closing.cashCollected), 'Payment Method': 'CASH', 'Payer / Customer': '', 'Staff Member': closing.closedBy.name, 'Payment Status': 'CLOSED' },
      { Date: closing.businessDate, 'Transaction / Bill Number': closing.id, Category: 'Day Closing', Description: 'UPI collected', Amount: toNumber(closing.upiCollected), 'Payment Method': 'UPI', 'Payer / Customer': '', 'Staff Member': closing.closedBy.name, 'Payment Status': 'CLOSED' },
      { Date: closing.businessDate, 'Transaction / Bill Number': closing.id, Category: 'Day Closing', Description: 'Credit card collected', Amount: toNumber(closing.cardCollected), 'Payment Method': 'CREDIT_CARD', 'Payer / Customer': '', 'Staff Member': closing.closedBy.name, 'Payment Status': 'CLOSED' },
      { Date: closing.businessDate, 'Transaction / Bill Number': closing.id, Category: 'Day Closing', Description: 'Cash difference', Amount: toNumber(closing.cashDifference), 'Payment Method': 'CASH', 'Payer / Customer': '', 'Staff Member': closing.closedBy.name, 'Payment Status': 'CLOSED' },
    ])
  } else {
    const bills = await prisma.bill.findMany({
      where: { createdAt: { gte: start, lte: end }, status: { not: 'VOID' } },
      include: {
        items: { include: { product: { include: { category: true } } } },
        payers: true,
        order: { select: { reference: true } },
        createdBy: { select: { name: true } },
      },
      orderBy: { createdAt: 'asc' },
    })
    const filter = category === 'overall' ? null : category
    rows = billRows(bills, filter)
  }

  const sheet = XLSX.utils.json_to_sheet(rows)
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, 'Report')
  const normalizedFormat = format === 'csv' ? 'csv' : 'xlsx'
  const output = normalizedFormat === 'csv'
    ? XLSX.write(workbook, { bookType: 'csv', type: 'buffer' })
    : XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' })
  const stamp = new Date().toISOString().slice(0, 10)
  return {
    buffer: output,
    filename: `cafe147-${category}-${stamp}.${normalizedFormat}`,
    mimeType: normalizedFormat === 'csv'
      ? 'text/csv; charset=utf-8'
      : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }
}
