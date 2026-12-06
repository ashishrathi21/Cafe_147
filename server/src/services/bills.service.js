import { prisma } from '../config/database.js'
import { HttpError } from '../utils/http-error.js'
import { roundMoney, toNumber } from '../utils/money.js'

const billInclude = {
  items: {
    include: { product: { select: { id: true, name: true, categoryId: true } } },
    orderBy: { createdAt: 'asc' },
  },
  payers: { orderBy: { createdAt: 'asc' } },
  payments: {
    include: {
      receivedBy: { select: { id: true, name: true } },
      reversedBy: { select: { id: true, name: true } },
      billPayer: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
  },
  gamingSession: { select: { id: true, gameType: true, resourceLabel: true, startedAt: true, endedAt: true } },
  order: { select: { id: true, orderNumber: true, reference: true } },
  createdBy: { select: { id: true, name: true } },
}

async function recalculateBillFinancials(tx, billId) {
  const bill = await tx.bill.findUnique({
    where: { id: billId },
    include: { items: true, payments: true },
  })
  if (!bill) throw new HttpError(404, 'Bill not found')

  const subtotal = roundMoney(bill.items.reduce((sum, item) => sum + toNumber(item.lineTotal), 0))
  const total = subtotal
  const amountPaid = roundMoney(
    bill.payments
      .filter((p) => p.status === 'SUCCEEDED')
      .reduce((sum, p) => sum + toNumber(p.amount), 0),
  )

  let status = bill.status
  if (status !== 'VOID') {
    if (amountPaid >= total && total > 0) status = 'PAID'
    else if (amountPaid > 0) status = 'PARTIALLY_PAID'
    else if (total === 0 && amountPaid === 0) status = 'PAID'
    else status = 'UNPAID'
  }

  return tx.bill.update({
    where: { id: billId },
    data: { subtotal, total, amountPaid, status },
    include: billInclude,
  })
}

export async function listBills({ status, source } = {}) {
  const where = {}
  if (status) where.status = status
  if (source) where.source = source

  return prisma.bill.findMany({
    where,
    include: billInclude,
    orderBy: { createdAt: 'desc' },
    take: 60,
  })
}

export async function getBillById(billId) {
  const bill = await prisma.bill.findUnique({
    where: { id: billId },
    include: billInclude,
  })
  if (!bill) throw new HttpError(404, 'Bill not found')
  return bill
}

export async function addBillItem(billId, data) {
  return prisma.$transaction(async (tx) => {
    const bill = await tx.bill.findUnique({ where: { id: billId } })
    if (!bill) throw new HttpError(404, 'Bill not found')
    if (bill.status === 'VOID') throw new HttpError(400, 'Cannot add items to a voided bill')

    if (data.type === 'PRODUCT') {
      if (!data.productId) throw new HttpError(400, 'Select a product to add')
      const qty = Math.round(data.quantity)
      if (qty < 1) throw new HttpError(400, 'Product quantity must be at least 1')

      const product = await tx.product.findUnique({ where: { id: data.productId } })
      if (!product || !product.isActive) throw new HttpError(404, 'Product not available')

      const updated = await tx.product.updateMany({
        where: { id: product.id, stockQuantity: { gte: qty } },
        data: { stockQuantity: { decrement: qty } },
      })
      if (updated.count === 0) {
        throw new HttpError(400, `Insufficient stock for ${product.name}`)
      }
      await tx.inventoryStockMovement.create({
        data: {
          productId: product.id,
          type: 'SALE',
          quantity: -qty,
          balanceAfter: product.stockQuantity - qty,
          reason: `Item added to bill ${bill.billNumber}`,
          createdById: null,
        },
      })

      const unitPrice = toNumber(product.price)
      const lineTotal = roundMoney(unitPrice * qty)
      await tx.billItem.create({
        data: {
          billId,
          type: 'PRODUCT',
          productId: product.id,
          description: product.name,
          quantity: qty,
          unitPrice,
          lineTotal,
        },
      })
    } else {
      if (!data.description || data.unitPrice === undefined) {
        throw new HttpError(400, 'Adjustment requires a description and unit price')
      }
      const lineTotal = roundMoney(data.quantity * data.unitPrice)
      await tx.billItem.create({
        data: {
          billId,
          type: 'ADJUSTMENT',
          description: data.description,
          quantity: data.quantity,
          unitPrice: data.unitPrice,
          lineTotal,
        },
      })
    }

    return recalculateBillFinancials(tx, billId)
  })
}

export async function setBillPayers(billId, payers) {
  return prisma.$transaction(async (tx) => {
    const bill = await tx.bill.findUnique({
      where: { id: billId },
      include: { payments: true },
    })
    if (!bill) throw new HttpError(404, 'Bill not found')
    if (bill.payments.some((p) => p.status === 'SUCCEEDED')) {
      throw new HttpError(400, 'Cannot replace payers after payments have been recorded')
    }

    await tx.billPayer.deleteMany({ where: { billId } })
    await tx.billPayer.createMany({
      data: payers.map((p) => ({
        billId,
        name: p.name,
        allocated: roundMoney(p.allocated),
      })),
    })

    return tx.bill.findUnique({ where: { id: billId }, include: billInclude })
  })
}

export async function recordPayment(billId, data, userId) {
  return prisma.$transaction(async (tx) => {
    const existingKey = await tx.payment.findUnique({ where: { idempotencyKey: data.idempotencyKey } })
    if (existingKey) {
      return tx.bill.findUnique({ where: { id: existingKey.billId }, include: billInclude })
    }

    const bill = await tx.bill.findUnique({ where: { id: billId } })
    if (!bill) throw new HttpError(404, 'Bill not found')
    if (bill.status === 'VOID') throw new HttpError(400, 'Cannot record payment on a voided bill')

    const remaining = roundMoney(toNumber(bill.total) - toNumber(bill.amountPaid))
    if (remaining <= 0) throw new HttpError(400, 'This bill is already fully paid')
    if (data.amount > remaining + 0.01) {
      throw new HttpError(400, `Payment exceeds remaining balance of ${remaining.toFixed(2)}`)
    }

    await tx.payment.create({
      data: {
        billId,
        billPayerId: data.billPayerId || null,
        amount: roundMoney(data.amount),
        method: data.method,
        idempotencyKey: data.idempotencyKey,
        reference: data.reference || null,
        receivedById: userId,
      },
    })

    return recalculateBillFinancials(tx, billId)
  })
}

export async function reversePayment(paymentId, reversalReason, userId) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { id: paymentId } })
    if (!payment) throw new HttpError(404, 'Payment record not found')
    if (payment.status === 'REVERSED') throw new HttpError(400, 'Payment is already reversed')

    await tx.payment.update({
      where: { id: paymentId },
      data: {
        status: 'REVERSED',
        reversedById: userId,
        reversedAt: new Date(),
        reversalReason,
      },
    })

    return recalculateBillFinancials(tx, payment.billId)
  })
}

export async function voidBill(billId) {
  const bill = await prisma.bill.findUnique({
    where: { id: billId },
    include: { payments: true },
  })
  if (!bill) throw new HttpError(404, 'Bill not found')
  if (bill.payments.some((p) => p.status === 'SUCCEEDED')) {
    throw new HttpError(400, 'Reverse all succeeded payments before voiding this bill')
  }

  return prisma.bill.update({
    where: { id: billId },
    data: { status: 'VOID' },
    include: billInclude,
  })
}
