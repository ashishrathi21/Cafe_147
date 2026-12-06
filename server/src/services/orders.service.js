import { prisma } from '../config/database.js'
import { HttpError } from '../utils/http-error.js'
import { generateReferenceCode, roundMoney, toNumber } from '../utils/money.js'
import { recalculateBillFinancials } from './bills.service.js'

const orderInclude = {
  items: true,
  bill: {
    select: {
      id: true,
      billNumber: true,
      status: true,
      total: true,
      amountPaid: true,
    },
  },
}

async function resolveOrderLines(tx, requestedItems, { publicOnly }) {
  const ids = [...new Set(requestedItems.map((i) => i.productId))]
  const products = await tx.product.findMany({
    where: {
      id: { in: ids },
      isActive: true,
      ...(publicOnly ? { publicOrderEnabled: true } : {}),
    },
  })
  const productMap = new Map(products.map((p) => [p.id, p]))

  const lines = []
  let total = 0

  for (const item of requestedItems) {
    const product = productMap.get(item.productId)
    if (!product) {
      throw new HttpError(400, 'One or more selected products are unavailable')
    }
    if (product.stockQuantity < item.quantity) {
      throw new HttpError(400, `Insufficient stock for ${product.name} (${product.stockQuantity} left)`)
    }
    const unitPrice = toNumber(product.price)
    const lineTotal = roundMoney(unitPrice * item.quantity)
    total = roundMoney(total + lineTotal)
    lines.push({
      productId: product.id,
      productName: product.name,
      quantity: item.quantity,
      unitPrice,
      lineTotal,
    })
  }

  return { lines, total }
}

async function createBillForOrder(tx, order, lines, total, source, userId) {
  for (const line of lines) {
    const updated = await tx.product.updateMany({
      where: { id: line.productId, stockQuantity: { gte: line.quantity } },
      data: { stockQuantity: { decrement: line.quantity } },
    })
    if (updated.count === 0) {
      throw new HttpError(400, `Insufficient stock for ${line.productName}`)
    }
    const product = await tx.product.findUnique({ where: { id: line.productId }, select: { stockQuantity: true } })
    await tx.inventoryStockMovement.create({
      data: {
        productId: line.productId,
        type: 'SALE',
        quantity: -line.quantity,
        balanceAfter: product.stockQuantity,
        reason: `Sale from ${order.orderNumber}`,
        createdById: userId,
      },
    })
  }

  const bill = await tx.bill.create({
    data: {
      billNumber: generateReferenceCode('BILL'),
      source,
      orderId: order.id,
      status: total === 0 ? 'PAID' : 'UNPAID',
      subtotal: total,
      total,
      amountPaid: 0,
      createdById: userId,
      items: { create: lines.map((line) => ({
        type: 'PRODUCT',
        productId: line.productId,
        description: line.productName,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        lineTotal: line.lineTotal,
      })) },
      payers: {
        create: { name: order.reference || 'Walk-in Customer', allocated: 0 },
      },
    },
  })

  const payer = await tx.billPayer.findFirst({
    where: { billId: bill.id },
    select: { id: true },
  })
  if (!payer) throw new HttpError(500, 'Could not create the counter sale payer')
  await tx.billItem.updateMany({
    where: { billId: bill.id },
    data: { billPayerId: payer.id },
  })

  return recalculateBillFinancials(tx, bill.id)
}

export async function createPublicOrder(data) {
  return prisma.$transaction(async (tx) => {
    const { lines } = await resolveOrderLines(tx, data.items, { publicOnly: true })
    return tx.order.create({
      data: {
        orderNumber: generateReferenceCode('ORD'),
        reference: data.reference || null,
        customerNote: data.customerNote || null,
        status: 'PENDING',
        items: { create: lines },
      },
      include: { items: true },
    })
  })
}

export async function createCounterOrder(data, userId) {
  return prisma.$transaction(async (tx) => {
    const { lines, total } = await resolveOrderLines(tx, data.items, { publicOnly: false })
    const order = await tx.order.create({
      data: {
        orderNumber: generateReferenceCode('ORD'),
        reference: data.reference || 'Counter Sale',
        customerNote: data.customerNote || null,
        status: 'COMPLETED',
        items: { create: lines },
      },
      include: { items: true },
    })

    const bill = await createBillForOrder(tx, order, lines, total, 'COUNTER_SALE', userId)
    return { order, bill }
  })
}

export async function attachOrderToBill(orderId, billId) {
  return prisma.$transaction(async (tx) => {
    const claimed = await tx.order.updateMany({
      where: { id: orderId, status: { in: ['PENDING', 'PREPARING', 'READY'] } },
      data: { status: 'COMPLETED' },
    })
    if (claimed.count !== 1) {
      throw new HttpError(409, 'This order is no longer available to attach to a tab')
    }

    const [order, bill] = await Promise.all([
      tx.order.findUnique({ where: { id: orderId }, include: { items: true, bill: true } }),
      tx.bill.findUnique({ where: { id: billId } }),
    ])
    if (!order) throw new HttpError(404, 'Order not found')
    if (order.bill) throw new HttpError(409, 'This order already has a bill')
    if (!bill) throw new HttpError(404, 'Bill not found')
    if (bill.status === 'VOID') throw new HttpError(400, 'Cannot attach an order to a voided bill')

    const quantities = new Map()
    for (const item of order.items) {
      quantities.set(item.productId, (quantities.get(item.productId) || 0) + item.quantity)
    }
    const products = await tx.product.findMany({
      where: { id: { in: [...quantities.keys()] }, isActive: true },
    })
    const productMap = new Map(products.map((product) => [product.id, product]))
    for (const [productId, quantity] of quantities) {
      const product = productMap.get(productId)
      if (!product) throw new HttpError(400, 'One or more ordered products are no longer available')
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
        throw new HttpError(409, `Stock changed while attaching ${product.name}; refresh and try again`)
      }
      await tx.inventoryStockMovement.create({
        data: {
          productId,
          type: 'SALE',
          quantity: -quantity,
          balanceAfter: product.stockQuantity - quantity,
          reason: `QR order ${order.orderNumber} added to bill ${bill.billNumber}`,
          createdById: null,
        },
      })
    }

    await tx.billItem.createMany({
      data: order.items.map((item) => ({
        billId,
        type: 'PRODUCT',
        productId: item.productId,
        description: item.productName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
      })),
    })
    const updatedBill = await recalculateBillFinancials(tx, billId)
    const updatedOrder = await tx.order.findUnique({ where: { id: orderId }, include: orderInclude })
    return { order: updatedOrder, bill: updatedBill }
  })
}

export async function listOrders({ status } = {}) {
  const where = status ? { status } : {}
  return prisma.order.findMany({
    where,
    include: orderInclude,
    orderBy: { createdAt: 'desc' },
    take: 60,
  })
}

export async function updateOrderStatus(orderId, status, userId) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true, bill: true },
    })
    if (!order) {
      throw new HttpError(404, 'Order not found')
    }
    if (order.status === 'CANCELLED') {
      throw new HttpError(400, 'Cancelled orders cannot be updated')
    }

    const updated = await tx.order.update({
      where: { id: orderId },
      data: { status },
      include: orderInclude,
    })

    if ((status === 'READY' || status === 'COMPLETED') && !order.bill) {
      const total = roundMoney(order.items.reduce((sum, i) => sum + toNumber(i.lineTotal), 0))
      await createBillForOrder(tx, order, order.items, total, 'QR_ORDER', userId)
      return tx.order.findUnique({ where: { id: orderId }, include: orderInclude })
    }

    return updated
  })
}
