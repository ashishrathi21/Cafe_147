import { prisma } from '../config/database.js'
import { HttpError } from '../utils/http-error.js'
import { generateReferenceCode, roundMoney, toNumber } from '../utils/money.js'
import { calculateEqualPayerShares } from './bill-allocation.js'
import { recalculateBillFinancials } from './bills.service.js'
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

  return prisma.$transaction(async (tx) => {
    const session = await tx.gamingSession.create({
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
      include: { players: { orderBy: { createdAt: 'asc' } } },
    })

    const bill = await tx.bill.create({
      data: {
        billNumber: generateReferenceCode('BILL'),
        source: 'GAMING_SESSION',
        gamingSessionId: session.id,
        status: 'PAID',
        subtotal: 0,
        total: 0,
        amountPaid: 0,
        createdById: userId,
      },
    })

    for (const player of session.players) {
      const payer = await tx.billPayer.create({
        data: { billId: bill.id, name: player.displayName, allocated: 0 },
      })
      await tx.gamingPlayer.update({
        where: { id: player.id },
        data: { billPayerId: payer.id },
      })
    }

    return tx.gamingSession.findUnique({ where: { id: session.id }, include: sessionInclude })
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
  if (responsiblePlayerIds?.some((id) => !existing.players.some((player) => player.id === id))) {
    throw new HttpError(400, 'One or more selected payers are not players in this session')
  }

  let chosenPlayers = responsiblePlayerIds?.length
    ? existing.players.filter((player) => responsiblePlayerIds.includes(player.id))
    : existing.players.filter((player) => player.isResponsibleForCharge)
  if (!chosenPlayers.length) chosenPlayers = existing.players

  const endedAt = new Date()
  const calculation = calculateSessionCharge(existing, endedAt)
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
    let bill = existing.bill
    if (!bill) {
      bill = await tx.bill.create({
        data: {
          billNumber: generateReferenceCode('BILL'),
          source: 'GAMING_SESSION',
          gamingSessionId: sessionId,
          status: 'PAID',
          subtotal: 0,
          total: 0,
          amountPaid: 0,
          createdById: userId,
        },
      })
    }

    const billPayers = await tx.billPayer.findMany({
      where: { billId: bill.id },
      orderBy: { createdAt: 'asc' },
    })
    for (const player of existing.players) {
      if (!player.billPayerId || !billPayers.some((payer) => payer.id === player.billPayerId)) {
        const payer = await tx.billPayer.create({
          data: { billId: bill.id, name: player.displayName, allocated: 0 },
        })
        await tx.gamingPlayer.update({ where: { id: player.id }, data: { billPayerId: payer.id } })
        player.billPayerId = payer.id
        billPayers.push(payer)
      }
    }

    const responsiblePayerIds = chosenPlayers.map((player) => player.billPayerId)
    if (responsiblePayerIds.some((id) => !id)) {
      throw new HttpError(400, 'Could not resolve a bill payer for this session')
    }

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

    for (const item of billItems) {
      const createdItem = await tx.billItem.create({
        data: {
          billId: bill.id,
          ...item,
          ...(responsiblePayerIds.length === 1
            ? { billPayerId: responsiblePayerIds[0] }
            : {
                payerShares: {
                  create: calculateEqualPayerShares(item.lineTotal, responsiblePayerIds),
                },
              }),
        },
      })
      if (!createdItem) throw new HttpError(500, 'Could not add the gaming charge to its bill')
    }

    const updatedBill = await recalculateBillFinancials(tx, bill.id)
    return { session: updatedSession, bill: updatedBill }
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
