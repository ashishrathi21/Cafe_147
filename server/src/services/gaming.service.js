import { prisma } from '../config/database.js'
import { HttpError } from '../utils/http-error.js'
import { generateReferenceCode, roundMoney, toNumber } from '../utils/money.js'
import { calculateSessionCharge } from './gaming-pricing.js'

const sessionInclude = {
  players: { orderBy: { createdAt: 'asc' } },
  createdBy: { select: { id: true, name: true } },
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

export async function listPricingRules() {
  return prisma.gamingPricingRule.findMany({
    orderBy: { gameType: 'asc' },
  })
}

export async function updatePricingRule(gameType, data) {
  return prisma.gamingPricingRule.upsert({
    where: { gameType },
    update: { ...data, isDemo: false },
    create: { gameType, ...data, isDemo: false },
  })
}

export async function listSessions({ status } = {}) {
  const where = status ? { status } : {}
  return prisma.gamingSession.findMany({
    where,
    include: sessionInclude,
    orderBy: [{ status: 'asc' }, { startedAt: 'desc' }],
    take: 50,
  })
}

export async function startSession(data, userId) {
  const rule = await prisma.gamingPricingRule.findUnique({ where: { gameType: data.gameType } })
  if (!rule) {
    throw new HttpError(400, `Pricing rule for ${data.gameType} has not been configured`)
  }
  if (rule.isDemo) {
    throw new HttpError(400, `Demo pricing for ${data.gameType} must be confirmed by an administrator before use`)
  }
  if (!rule.isActive) {
    throw new HttpError(400, `Pricing rule for ${data.gameType} is not active`)
  }

  return prisma.gamingSession.create({
    data: {
      gameType: data.gameType,
      resourceLabel: data.resourceLabel,
      playerGroup: data.playerGroup || null,
      paymentResponsibility: data.paymentResponsibility,
      responsibilityLabel: data.responsibilityLabel || null,
      pricingModeSnapshot: rule.pricingMode,
      ratePerIntervalSnapshot: rule.ratePerInterval,
      billingIntervalMinutesSnapshot: rule.billingIntervalMinutes,
      minimumChargeSnapshot: rule.minimumCharge,
      fixedPriceSnapshot: rule.fixedPrice,
      notes: data.notes || null,
      createdById: userId,
      players: {
        create: data.players.map((player) => ({
          displayName: player.displayName,
          teamName: player.teamName || null,
          isResponsibleForCharge: Boolean(player.isResponsibleForCharge),
        })),
      },
    },
    include: sessionInclude,
  })
}

function buildBillPayers(session, responsibleIds, totalCharge) {
  const players = session.players
  let chosen = responsibleIds?.length
    ? players.filter((p) => responsibleIds.includes(p.id))
    : players.filter((p) => p.isResponsibleForCharge)

  if (chosen.length === 0) {
    chosen = players
  }

  const share = roundMoney(totalCharge / chosen.length)
  return chosen.map((player, index) => {
    const isLast = index === chosen.length - 1
    const allocated = isLast
      ? roundMoney(totalCharge - share * (chosen.length - 1))
      : share
    return { name: player.displayName, allocated }
  })
}

export async function endSession(sessionId, { notes, responsiblePlayerIds } = {}, userId) {
  const existing = await prisma.gamingSession.findUnique({
    where: { id: sessionId },
    include: { players: true, bill: true },
  })

  if (!existing) {
    throw new HttpError(404, 'Gaming session not found')
  }
  if (existing.status !== 'ACTIVE') {
    throw new HttpError(400, 'Only active gaming sessions can be ended')
  }
  if (existing.bill) {
    throw new HttpError(409, 'A bill has already been generated for this session')
  }

  const endedAt = new Date()
  const calculation = calculateSessionCharge(existing, endedAt)
  const payers = buildBillPayers(existing, responsiblePlayerIds, calculation.finalCharge)
  const durationMinutes = Math.floor(calculation.durationMs / 60_000)
  const durationLabel = durationMinutes >= 60
    ? `${Math.floor(durationMinutes / 60)}h ${durationMinutes % 60}m`
    : `${durationMinutes}m`
  const itemDescription = existing.pricingModeSnapshot === 'FIXED'
    ? `${existing.gameType} · ${existing.resourceLabel} · Fixed price · ${durationLabel}`
    : `${existing.gameType} · ${existing.resourceLabel} · ${durationLabel} · ${calculation.billableIntervals} × ${formatRate(calculation.invoiceUnitPrice)} / ${existing.billingIntervalMinutesSnapshot} min`
  const billItems = [{
    type: 'GAMING',
    description: itemDescription,
    quantity: calculation.billableIntervals,
    unitPrice: calculation.invoiceUnitPrice,
    lineTotal: calculation.invoiceBaseCharge,
  }]
  if (calculation.adjustment !== 0) {
    billItems.push({
      type: 'GAMING',
      description: 'Minimum / rounding adjustment',
      quantity: 1,
      unitPrice: calculation.adjustment,
      lineTotal: calculation.adjustment,
    })
  }

  return prisma.$transaction(async (tx) => {
    if (responsiblePlayerIds?.length) {
      await tx.gamingPlayer.updateMany({
        where: { sessionId },
        data: { isResponsibleForCharge: false },
      })
      await tx.gamingPlayer.updateMany({
        where: { sessionId, id: { in: responsiblePlayerIds } },
        data: { isResponsibleForCharge: true },
      })
    }

    const updatedSession = await tx.gamingSession.update({
      where: { id: sessionId },
      data: {
        status: 'COMPLETED',
        endedAt,
        calculatedCharge: calculation.finalCharge,
        ...(notes !== undefined ? { notes: notes || null } : {}),
      },
    })

    const bill = await tx.bill.create({
      data: {
        billNumber: generateReferenceCode('BILL'),
        source: 'GAMING_SESSION',
        gamingSessionId: sessionId,
        status: calculation.finalCharge === 0 ? 'PAID' : 'UNPAID',
        subtotal: calculation.finalCharge,
        total: calculation.finalCharge,
        amountPaid: 0,
        createdById: userId,
        items: {
          create: billItems,
        },
        payers: {
          create: payers,
        },
      },
      include: { items: true, payers: true },
    })

    return { session: updatedSession, bill }
  })
}

function formatRate(value) {
  return `₹${toNumber(value).toFixed(2)}`
}

export async function cancelSession(sessionId, { notes } = {}) {
  const existing = await prisma.gamingSession.findUnique({ where: { id: sessionId } })
  if (!existing) {
    throw new HttpError(404, 'Gaming session not found')
  }
  if (existing.status !== 'ACTIVE') {
    throw new HttpError(400, 'Only active gaming sessions can be cancelled')
  }

  return prisma.gamingSession.update({
    where: { id: sessionId },
    data: {
      status: 'CANCELLED',
      endedAt: new Date(),
      ...(notes !== undefined ? { notes: notes || null } : {}),
    },
    include: sessionInclude,
  })
}
