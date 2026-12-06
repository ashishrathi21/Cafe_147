import { prisma } from '../config/database.js'
import { HttpError } from '../utils/http-error.js'
import { roundMoney, toNumber } from '../utils/money.js'
import {
  calculateEqualPayerShares,
  calculatePayerAllocations,
  findPayerAllocationFloorViolations,
  hasUnassignedBillItems,
} from './bill-allocation.js'

const billInclude = {
  items: {
    include: {
      payerShares: true,
      product: { select: { id: true, name: true, categoryId: true } },
    },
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

export async function recalculateBillFinancials(tx, billId) {
  const bill = await tx.bill.findUnique({
    where: { id: billId },
    include: { items: { include: { payerShares: true } }, payments: true, payers: true },
  })
  if (!bill) throw new HttpError(404, 'Bill not found')

  const allocations = calculatePayerAllocations(bill.items)
  const floorViolations = findPayerAllocationFloorViolations(allocations, bill.payers, bill.payments)
  if (floorViolations.length) {
    const names = bill.payers
      .filter((payer) => floorViolations.includes(payer.id))
      .map((payer) => payer.name)
    throw new HttpError(400, `Item changes cannot reduce allocations below amounts already paid by ${names.join(', ')}`)
  }

  await Promise.all(bill.payers.map((payer) =>
    tx.billPayer.update({
      where: { id: payer.id },
      data: { allocated: allocations.get(payer.id) || 0 },
    }),
  ))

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

export async function addBillItems(billId, items) {
  return prisma.$transaction(async (tx) => {
    const bill = await tx.bill.findUnique({ where: { id: billId } })
    if (!bill) throw new HttpError(404, 'Bill not found')
    if (bill.status === 'VOID') throw new HttpError(400, 'Cannot add items to a voided bill')

    const quantities = new Map()
    for (const item of items) {
      quantities.set(item.productId, (quantities.get(item.productId) || 0) + item.quantity)
    }
    const products = await tx.product.findMany({
      where: { id: { in: [...quantities.keys()] }, isActive: true },
    })
    const productMap = new Map(products.map((product) => [product.id, product]))

    for (const [productId, quantity] of quantities) {
      const product = productMap.get(productId)
      if (!product) throw new HttpError(404, 'One or more products are not available')
      if (product.stockQuantity < quantity) {
        throw new HttpError(400, `Insufficient stock for ${product.name} (${product.stockQuantity} left)`)
      }
    }

    for (const [productId, quantity] of quantities) {
      const product = productMap.get(productId)
      const updated = await tx.product.updateMany({
        where: { id: productId, isActive: true, stockQuantity: { gte: quantity } },
        data: { stockQuantity: { decrement: quantity } },
      })
      if (updated.count !== 1) {
        throw new HttpError(409, `Stock changed while adding ${product.name}; refresh and try again`)
      }
      await tx.inventoryStockMovement.create({
        data: {
          productId,
          type: 'SALE',
          quantity: -quantity,
          balanceAfter: product.stockQuantity - quantity,
          reason: `Counter items added to bill ${bill.billNumber}`,
          createdById: null,
        },
      })
      const unitPrice = toNumber(product.price)
      await tx.billItem.create({
        data: {
          billId,
          type: 'PRODUCT',
          productId,
          description: product.name,
          quantity,
          unitPrice,
          lineTotal: roundMoney(unitPrice * quantity),
        },
      })
    }

    return recalculateBillFinancials(tx, billId)
  })
}

export async function setBillPayers(billId, payers) {
  return prisma.$transaction(async (tx) => {
    const bill = await tx.bill.findUnique({ where: { id: billId }, include: { payers: true } })
    if (!bill) throw new HttpError(404, 'Bill not found')
    if (bill.status === 'VOID') throw new HttpError(400, 'Cannot add payers to a voided bill')

    const existingNames = new Set(bill.payers.map((payer) => payer.name.toLocaleLowerCase()))
    const newPayers = []
    for (const payer of payers) {
      const name = payer.name.trim()
      const normalizedName = name.toLocaleLowerCase()
      if (!existingNames.has(normalizedName)) {
        newPayers.push(name)
        existingNames.add(normalizedName)
      }
    }
    if (newPayers.length) {
      await tx.billPayer.createMany({
        data: newPayers.map((name) => ({ billId, name, allocated: 0 })),
      })
    }

    return recalculateBillFinancials(tx, billId)
  })
}

export async function assignBillItemPayers(billId, itemId, data) {
  return prisma.$transaction(async (tx) => {
    const bill = await tx.bill.findUnique({ where: { id: billId } })
    if (!bill) throw new HttpError(404, 'Bill not found')
    if (bill.status === 'VOID') throw new HttpError(400, 'Cannot assign items on a voided bill')

    const item = await tx.billItem.findFirst({ where: { id: itemId, billId } })
    if (!item) throw new HttpError(404, 'Bill item not found')

    const payerIds = data.splitPayerIds || (data.billPayerId ? [data.billPayerId] : [])
    const uniquePayerIds = [...new Set(payerIds)]
    if (uniquePayerIds.length !== payerIds.length) {
      throw new HttpError(400, 'Choose each payer only once')
    }

    if (uniquePayerIds.length) {
      const payers = await tx.billPayer.findMany({
        where: { billId, id: { in: uniquePayerIds } },
        select: { id: true },
      })
      if (payers.length !== uniquePayerIds.length) {
        throw new HttpError(400, 'One or more selected payers do not belong to this bill')
      }
    }

    await tx.billItemPayerShare.deleteMany({ where: { billItemId: itemId } })
    await tx.billItem.update({
      where: { id: itemId },
      data: {
        billPayerId: uniquePayerIds.length === 1 ? uniquePayerIds[0] : null,
      },
    })

    if (uniquePayerIds.length > 1) {
      const shares = calculateEqualPayerShares(item.lineTotal, uniquePayerIds)
      await tx.billItemPayerShare.createMany({
        data: shares.map((share) => ({ billItemId: itemId, ...share })),
      })
    }

    return recalculateBillFinancials(tx, billId)
  })
}

export async function recordPayment(billId, data, userId) {
  return prisma.$transaction(async (tx) => {
    const existingKey = await tx.payment.findUnique({ where: { idempotencyKey: data.idempotencyKey } })
    if (existingKey) {
      return tx.bill.findUnique({ where: { id: existingKey.billId }, include: billInclude })
    }

    const bill = await tx.bill.findUnique({
      where: { id: billId },
      include: {
        items: { include: { payerShares: true } },
        payers: true,
        payments: true,
      },
    })
    if (!bill) throw new HttpError(404, 'Bill not found')
    if (bill.status === 'VOID') throw new HttpError(400, 'Cannot record payment on a voided bill')

    const remaining = roundMoney(toNumber(bill.total) - toNumber(bill.amountPaid))
    if (remaining <= 0) throw new HttpError(400, 'This bill is already fully paid')
    const amount = roundMoney(data.amount)
    if (amount > remaining + 0.001) {
      throw new HttpError(400, `Payment exceeds remaining balance of ${remaining.toFixed(2)}`)
    }
    if (bill.payers.length && !data.billPayerId) {
      throw new HttpError(400, 'Select a payer for this payment')
    }
    if (data.billPayerId) {
      const payer = bill.payers.find((entry) => entry.id === data.billPayerId)
      if (!payer) throw new HttpError(400, 'Selected payer does not belong to this bill')
      const paidByPayer = roundMoney(bill.payments
        .filter((payment) => payment.status === 'SUCCEEDED' && payment.billPayerId === payer.id)
        .reduce((sum, payment) => sum + toNumber(payment.amount), 0))
      const payerRemaining = roundMoney(toNumber(payer.allocated) - paidByPayer)
      if (amount > payerRemaining + 0.001) {
        throw new HttpError(400, `${payer.name} has only ${payerRemaining.toFixed(2)} remaining`)
      }
    }
    if (
      amount >= remaining &&
      hasUnassignedBillItems(bill.items)
    ) {
      throw new HttpError(400, 'Assign all bill items to payers before fully paying this bill')
    }

    await tx.payment.create({
      data: {
        billId,
        billPayerId: data.billPayerId || null,
        amount,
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
