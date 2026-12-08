import { prisma } from '../config/database.js'

export async function recordAuditLog({ actorId = null, action, entityType, entityId = null, details = null }, tx = prisma) {
  return tx.auditLog.create({
    data: {
      actorId,
      action,
      entityType,
      entityId,
      details,
    },
  })
}

export async function listAuditLogs({ entityType, limit = 100 } = {}) {
  return prisma.auditLog.findMany({
    where: entityType ? { entityType } : {},
    include: { actor: { select: { id: true, name: true, role: true } } },
    orderBy: { createdAt: 'desc' },
    take: limit,
  })
}
