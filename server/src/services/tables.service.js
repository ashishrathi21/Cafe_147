import crypto from 'node:crypto'
import { prisma } from '../config/database.js'
import { HttpError } from '../utils/http-error.js'
import { recordAuditLog } from './audit.service.js'

function makeTableCode(tableNumber) {
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase()
  return `TBL-${String(tableNumber).padStart(2, '0')}-${suffix}`
}

export async function listTables() {
  return prisma.cafeTable.findMany({
    orderBy: { tableNumber: 'asc' },
    include: {
      _count: {
        select: {
          orders: true,
          bills: { where: { status: { in: ['UNPAID', 'PARTIALLY_PAID'] } } },
        },
      },
    },
  })
}

export async function createTable(data, actorId) {
  const existingNum = await prisma.cafeTable.findUnique({ where: { tableNumber: data.tableNumber } })
  if (existingNum) {
    throw new HttpError(409, `Table number ${data.tableNumber} already exists`)
  }
  const code = `TBL-${String(data.tableNumber).padStart(2, '0')}`
  const existingCode = await prisma.cafeTable.findUnique({ where: { code } })
  const table = await prisma.cafeTable.create({
    data: {
      ...data,
      code: existingCode ? makeTableCode(data.tableNumber) : code,
    },
  })
  await recordAuditLog({
    actorId,
    action: 'TABLE_CREATED',
    entityType: 'CafeTable',
    entityId: table.id,
    details: { tableNumber: table.tableNumber, name: table.name, code: table.code },
  })
  return table
}

export async function updateTable(id, data, actorId) {
  const table = await prisma.cafeTable.update({
    where: { id },
    data,
  })
  await recordAuditLog({
    actorId,
    action: 'TABLE_UPDATED',
    entityType: 'CafeTable',
    entityId: id,
    details: data,
  })
  return table
}

export async function regenerateTableCode(id, actorId) {
  const existing = await prisma.cafeTable.findUnique({ where: { id } })
  if (!existing) throw new HttpError(404, 'Table not found')
  const code = makeTableCode(existing.tableNumber)
  const updated = await prisma.cafeTable.update({
    where: { id },
    data: { code },
  })
  await recordAuditLog({
    actorId,
    action: 'TABLE_QR_REGENERATED',
    entityType: 'CafeTable',
    entityId: id,
    details: { code },
  })
  return updated
}

export async function deleteTable(id, actorId) {
  const table = await prisma.cafeTable.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          orders: { where: { status: { in: ['PENDING', 'PREPARING', 'READY'] } } },
          bills: { where: { status: { in: ['UNPAID', 'PARTIALLY_PAID'] } } },
        },
      },
    },
  })
  if (!table) throw new HttpError(404, 'Table not found')
  if (table._count.bills > 0 || table._count.orders > 0) {
    throw new HttpError(409, `${table.name} has open bills or orders. Settle them before deleting.`)
  }
  await prisma.cafeTable.delete({ where: { id } })
  await recordAuditLog({
    actorId,
    action: 'TABLE_DELETED',
    entityType: 'CafeTable',
    entityId: id,
    details: { tableNumber: table.tableNumber, name: table.name, code: table.code },
  })
  return table
}

export async function resolvePublicTable(tableParam) {
  if (!tableParam) return null
  const trimmed = String(tableParam).trim()
  const numeric = /^\d+$/.test(trimmed) ? Number(trimmed) : null
  const table = await prisma.cafeTable.findFirst({
    where: {
      OR: [
        { code: trimmed },
        ...(numeric !== null ? [{ tableNumber: numeric }] : []),
      ],
    },
  })
  if (!table) {
    throw new HttpError(404, 'This table QR code is invalid')
  }
  if (!table.isActive || !table.qrEnabled) {
    throw new HttpError(403, `QR ordering is currently disabled for ${table.name}`)
  }
  return table
}
