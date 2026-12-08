import { prisma } from '../config/database.js'
import { HttpError } from '../utils/http-error.js'
import { generateReferenceCode, roundMoney, toNumber } from '../utils/money.js'
import { recordAuditLog } from './audit.service.js'
import { recalculateBillFinancials } from './bills.service.js'
import { getBusinessSettings } from './settings.service.js'
import { resolvePublicTable } from './tables.service.js'

const orderInclude = {
  items: true,
  table: { select: { id: true, tableNumber: true, name: true, code: true } },
  attachedTab: {
    select: {
      id: true,
      billNumber: true,
      tabName: true,
      status: true,
      total: true,
      amountPaid: true,
    },
  },
  bill: {
    select: {
      id: true,
      billNumber: true,
      tabName: true,
      status: true,
      total: true,
      amountPaid: true,
    },
  },
}

async function resolveOrderLines(tx, requestedItems, { publicOnly, counterOnly }) {
  const ids = [...new Set(requestedItems.map((i) => i.productId))]
  const products = await tx.product.findMany({
    where: {
      id: { in: ids },
      isActive: true,
      ...(counterOnly ? { counterOrderEnabled: true } : {}),
      ...(publicOnly ? { publicOrderEnabled: true, category: { is: { isActive: true, publicOrderEnabled: true } } } : {}),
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
    if (product.stockTracked && product.stockQuantity < item.quantity) {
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

async function deductOrderStockOnce(tx, order, lines, reasonPrefix, userId = null) {
  if (order.stockDeducted) return
  for (const line of lines) {
    const product = await tx.product.findUnique({ where: { id: line.productId } })
    if (!product) throw new HttpError(400, `${line.productName} is no longer available`)
    if (!product.stockTracked) continue

    const updated = await tx.product.updateMany({
      where: { id: line.productId, stockQuantity: { gte: line.quantity } },
      data: { stockQuantity: { decrement: line.quantity } },
    })
    if (updated.count === 0) {
      throw new HttpError(400, `Insufficient stock for ${line.productName}`)
    }
    const after = await tx.product.findUnique({ where: { id: line.productId }, select: { stockQuantity: true } })
    await tx.inventoryStockMovement.create({
      data: {
        productId: line.productId,
        type: 'SALE',
        quantity: -line.quantity,
        balanceAfter: after.stockQuantity,
        reason: `${reasonPrefix} (${order.orderNumber})`,
        createdById: userId,
      },
    })
  }
  await tx.order.update({
    where: { id: order.id },
    data: { stockDeducted: true },
  })
}

async function createBillForOrder(tx, order, lines, total, source, userId) {
  await deductOrderStockOnce(tx, order, lines, `Sale from ${source}`, userId)

  const bill = await tx.bill.create({
    data: {
      billNumber: generateReferenceCode('TAB'),
      tabName: order.reference || order.table?.name || 'Walk-in Sale',
      tableId: order.tableId || null,
      source,
      orderId: order.id,
      status: total === 0 ? 'PAID' : 'UNPAID',
      subtotal: total,
      total,
      amountPaid: 0,
      createdById: userId,
      items: {
        create: lines.map((line) => ({
          type: 'PRODUCT',
          productId: line.productId,
          description: line.productName,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          lineTotal: line.lineTotal,
        })),
      },
      payers: {
        create: { name: order.reference || order.table?.name || 'Walk-in Customer', allocated: 0 },
      },
    },
  })

  const payer = await tx.billPayer.findFirst({
    where: { billId: bill.id },
    select: { id: true },
  })
  if (!payer) throw new HttpError(500, 'Could not create the order payer')
  await tx.billItem.updateMany({
    where: { billId: bill.id },
    data: { billPayerId: payer.id },
  })
  await tx.order.update({
    where: { id: order.id },
    data: { attachedBillId: bill.id },
  })

  return recalculateBillFinancials(tx, bill.id)
}

export async function createPublicOrder(data) {
  const settings = await getBusinessSettings()
  if (!settings.qrOrderingEnabled) {
    throw new HttpError(403, 'Customer QR ordering is currently paused. Please order at the counter.')
  }

  let table = null
  if (data.tableCode) {
    table = await resolvePublicTable(data.tableCode)
  }

  return prisma.$transaction(async (tx) => {
    const { lines } = await resolveOrderLines(tx, data.items, { publicOnly: true, counterOnly: false })
    return tx.order.create({
      data: {
        orderNumber: generateReferenceCode('ORD'),
        tableId: table?.id || null,
        reference: table ? table.name : (data.reference || null),
        customerNote: data.customerNote || null,
        status: 'PENDING',
        stockDeducted: false,
        items: { create: lines },
      },
      include: orderInclude,
    })
  })
}

export async function createCounterOrder(data, userId) {
  return prisma.$transaction(async (tx) => {
    const { lines, total } = await resolveOrderLines(tx, data.items, { publicOnly: false, counterOnly: true })
    const order = await tx.order.create({
      data: {
        orderNumber: generateReferenceCode('ORD'),
        reference: data.reference || 'Counter Sale',
        customerNote: data.customerNote || null,
        status: 'COMPLETED',
        stockDeducted: false,
        items: { create: lines },
      },
      include: { ...orderInclude, items: true },
    })

    const bill = await createBillForOrder(tx, order, lines, total, 'COUNTER_SALE', userId)
    return { order: await tx.order.findUnique({ where: { id: order.id }, include: orderInclude }), bill }
  })
}

export async function attachOrderToBill(orderId, billId, userId = null) {
  return prisma.$transaction(async (tx) => {
    const [order, bill] = await Promise.all([
      tx.order.findUnique({ where: { id: orderId }, include: { items: true, bill: true } }),
      tx.bill.findUnique({ where: { id: billId } }),
    ])
    if (!order) throw new HttpError(404, 'Order not found')
    if (order.status === 'CANCELLED') throw new HttpError(400, 'Cancelled orders cannot be attached to a tab')
    if (order.bill || order.attachedBillId) throw new HttpError(409, 'This order is already attached to a tab')
    if (!bill) throw new HttpError(404, 'Target tab not found')
    if (bill.status === 'VOID') throw new HttpError(400, 'Cannot attach an order to a voided tab')

    await deductOrderStockOnce(tx, order, order.items, `QR order attached to ${bill.billNumber}`, userId)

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

    await tx.order.update({
      where: { id: orderId },
      data: { status: 'COMPLETED', attachedBillId: billId },
    })

    await recordAuditLog({
      actorId: userId,
      action: 'ORDER_ATTACHED_TO_TAB',
      entityType: 'Order',
      entityId: orderId,
      details: { orderNumber: order.orderNumber, billId, billNumber: bill.billNumber },
    }, tx)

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
    take: 80,
  })
}

export async function updateOrderStatus(orderId, status, userId) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true, bill: true, table: true },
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

    // Only create a standalone bill if the order is NOT already attached to a Group Tab
    if ((status === 'READY' || status === 'COMPLETED') && !order.bill && !order.attachedBillId) {
      const total = roundMoney(order.items.reduce((sum, i) => sum + toNumber(i.lineTotal), 0))
      await createBillForOrder(tx, order, order.items, total, 'QR_ORDER', userId)
      return tx.order.findUnique({ where: { id: orderId }, include: orderInclude })
    }

    return updated
  })
}
