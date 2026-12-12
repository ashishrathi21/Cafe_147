import { prisma } from '../config/database.js'
import { HttpError } from '../utils/http-error.js'
import { generateReferenceCode, roundMoney, toNumber } from '../utils/money.js'
import { recordAuditLog } from './audit.service.js'
import { calculateEqualPayerShares } from './bill-allocation.js'
import { recalculateBillFinancials } from './bills.service.js'
import { calculateSessionCharge, isPeakWindow } from './gaming-pricing.js'
import { getBusinessSettings } from './settings.service.js'
import { isAdminRole } from '../config/roles.js'

const sessionInclude = {
  players: { orderBy: { createdAt: 'asc' } },
  resource: true,
  package: true,
  createdBy: { select: { id: true, name: true } },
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
  tab: {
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

export async function listResources() {
  return prisma.gamingResource.findMany({
    include: {
      reservations: {
        where: { status: 'RESERVED' },
        orderBy: { reservedFor: 'asc' },
        take: 1,
      },
      maintenances: {
        where: { endedAt: null },
        orderBy: { startedAt: 'desc' },
        take: 1,
      },
    },
    orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
  })
}

export async function createResource(data, actorId) {
  const resource = await prisma.gamingResource.create({
    data: { ...data, status: data.isActive === false ? 'INACTIVE' : 'AVAILABLE' },
  })
  await recordAuditLog({
    actorId,
    action: 'GAMING_RESOURCE_CREATED',
    entityType: 'GamingResource',
    entityId: resource.id,
    details: data,
  })
  return resource
}

export async function updateResource(id, data, actorId) {
  const resource = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "gaming_resources" WHERE "id" = ${id} FOR UPDATE`
    const current = await tx.gamingResource.findUnique({ where: { id } })
    if (!current) throw new HttpError(404, 'Gaming resource not found')
    if (data.isActive === false && !['AVAILABLE', 'INACTIVE'].includes(current.status)) {
      throw new HttpError(409, 'A playing, reserved, or maintenance resource cannot be disabled')
    }
    if (data.gameType && data.gameType !== current.gameType) {
      const activeSession = await tx.gamingSession.findFirst({
        where: { resourceId: id, status: 'ACTIVE' },
        select: { id: true },
      })
      if (activeSession) throw new HttpError(409, 'A resource with an active session cannot change game type')
    }
    return tx.gamingResource.update({
      where: { id },
      data: {
        ...data,
        ...(data.isActive === false ? { status: 'INACTIVE' } : {}),
        ...(data.isActive === true && current.status === 'INACTIVE' ? { status: 'AVAILABLE' } : {}),
      },
    })
  })
  await recordAuditLog({
    actorId,
    action: 'GAMING_RESOURCE_UPDATED',
    entityType: 'GamingResource',
    entityId: resource.id,
    details: data,
  })
  return resource
}

export async function deleteResource(id, actorId) {
  const resource = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "gaming_resources" WHERE "id" = ${id} FOR UPDATE`
    const current = await tx.gamingResource.findUnique({ where: { id } })
    if (!current) throw new HttpError(404, 'Gaming resource not found')
    const activeSession = await tx.gamingSession.findFirst({
      where: { resourceId: id, status: 'ACTIVE' },
      select: { id: true },
    })
    if (activeSession) throw new HttpError(409, 'A resource with an active session cannot be deleted')
    return tx.gamingResource.delete({ where: { id } })
  })
  await recordAuditLog({
    actorId,
    action: 'GAMING_RESOURCE_DELETED',
    entityType: 'GamingResource',
    entityId: id,
    details: { name: resource.name, gameType: resource.gameType },
  })
  return resource
}

export async function createReservation(resourceId, data, actorId) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "gaming_resources" WHERE "id" = ${resourceId} FOR UPDATE`
    const resource = await tx.gamingResource.findUnique({ where: { id: resourceId } })
    if (!resource) throw new HttpError(404, 'Gaming resource not found')
    if (resource.status !== 'AVAILABLE' || !resource.isActive) {
      throw new HttpError(409, 'Only an available resource can be reserved')
    }
    const activeSession = await tx.gamingSession.findFirst({
      where: { resourceId, status: 'ACTIVE' },
      select: { id: true },
    })
    if (activeSession) throw new HttpError(409, 'This resource already has an active session')

    const reservation = await tx.gamingReservation.create({
      data: {
        resourceId,
        customerName: data.customerName,
        reservedFor: new Date(data.reservedFor),
        durationMinutes: data.durationMinutes,
        notes: data.notes || null,
        createdById: actorId,
      },
    })
    await tx.gamingResource.update({
      where: { id: resourceId },
      data: { status: 'RESERVED' },
    })
    await recordAuditLog({
      actorId,
      action: 'GAMING_RESOURCE_RESERVED',
      entityType: 'GamingReservation',
      entityId: reservation.id,
      details: { resourceId, customerName: data.customerName, reservedFor: data.reservedFor },
    }, tx)
    return reservation
  })
}

export async function cancelReservation(reservationId, actorId) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.gamingReservation.findUnique({
      where: { id: reservationId },
      select: { resourceId: true },
    })
    if (!existing) throw new HttpError(404, 'Reservation not found')
    await tx.$queryRaw`SELECT "id" FROM "gaming_resources" WHERE "id" = ${existing.resourceId} FOR UPDATE`
    const reservation = await tx.gamingReservation.findUnique({ where: { id: reservationId } })
    if (!reservation || reservation.status !== 'RESERVED') {
      throw new HttpError(409, 'Only an active reservation can be cancelled')
    }
    const updated = await tx.gamingReservation.update({
      where: { id: reservationId },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    })
    await tx.gamingResource.updateMany({
      where: { id: reservation.resourceId, status: 'RESERVED' },
      data: { status: 'AVAILABLE' },
    })
    await recordAuditLog({
      actorId,
      action: 'GAMING_RESERVATION_CANCELLED',
      entityType: 'GamingReservation',
      entityId: reservationId,
      details: { resourceId: reservation.resourceId },
    }, tx)
    return updated
  })
}

export async function startResourceMaintenance(resourceId, { reason }, actorId) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "gaming_resources" WHERE "id" = ${resourceId} FOR UPDATE`
    const resource = await tx.gamingResource.findUnique({ where: { id: resourceId } })
    if (!resource) throw new HttpError(404, 'Gaming resource not found')
    if (resource.status !== 'AVAILABLE' || !resource.isActive) {
      throw new HttpError(409, 'Only an available resource can be placed in maintenance')
    }
    const activeSession = await tx.gamingSession.findFirst({
      where: { resourceId, status: 'ACTIVE' },
      select: { id: true },
    })
    if (activeSession) throw new HttpError(409, 'End the active session before starting maintenance')
    const maintenance = await tx.gamingResourceMaintenance.create({
      data: { resourceId, reason, startedById: actorId },
    })
    await tx.gamingResource.update({
      where: { id: resourceId },
      data: { status: 'MAINTENANCE' },
    })
    await recordAuditLog({
      actorId,
      action: 'GAMING_RESOURCE_MAINTENANCE_STARTED',
      entityType: 'GamingResourceMaintenance',
      entityId: maintenance.id,
      details: { resourceId, reason },
    }, tx)
    return maintenance
  })
}

export async function restoreResource(resourceId, actorId) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "gaming_resources" WHERE "id" = ${resourceId} FOR UPDATE`
    const resource = await tx.gamingResource.findUnique({ where: { id: resourceId } })
    if (!resource) throw new HttpError(404, 'Gaming resource not found')
    if (resource.status !== 'MAINTENANCE') throw new HttpError(409, 'This resource is not under maintenance')
    const maintenance = await tx.gamingResourceMaintenance.findFirst({
      where: { resourceId, endedAt: null },
      orderBy: { startedAt: 'desc' },
    })
    if (!maintenance) throw new HttpError(409, 'No open maintenance record exists for this resource')
    const restored = await tx.gamingResourceMaintenance.update({
      where: { id: maintenance.id },
      data: { endedAt: new Date(), endedById: actorId },
    })
    await tx.gamingResource.update({
      where: { id: resourceId },
      data: { status: resource.isActive ? 'AVAILABLE' : 'INACTIVE' },
    })
    await recordAuditLog({
      actorId,
      action: 'GAMING_RESOURCE_MAINTENANCE_ENDED',
      entityType: 'GamingResourceMaintenance',
      entityId: maintenance.id,
      details: { resourceId },
    }, tx)
    return restored
  })
}

export async function getResourceHistory(resourceId) {
  const resource = await prisma.gamingResource.findUnique({
    where: { id: resourceId },
    select: { id: true },
  })
  if (!resource) throw new HttpError(404, 'Gaming resource not found')
  const [sessions, reservations, maintenances] = await Promise.all([
    prisma.gamingSession.findMany({
      where: { resourceId },
      include: { players: true, package: true, bill: { select: { id: true, billNumber: true, status: true } } },
      orderBy: { startedAt: 'desc' },
      take: 30,
    }),
    prisma.gamingReservation.findMany({
      where: { resourceId },
      orderBy: { reservedFor: 'desc' },
      take: 30,
    }),
    prisma.gamingResourceMaintenance.findMany({
      where: { resourceId },
      orderBy: { startedAt: 'desc' },
      take: 30,
    }),
  ])
  return { sessions, reservations, maintenances }
}

export async function listPackages() {
  return prisma.gamingPackage.findMany({
    orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
  })
}

export async function updatePackage(id, data, actorId) {
  const pkg = await prisma.gamingPackage.update({
    where: { id },
    data: {
      ...data,
      ...(data.basePrice !== undefined ? { basePrice: roundMoney(data.basePrice) } : {}),
      ...(data.peakPrice !== undefined ? { peakPrice: data.peakPrice === null ? null : roundMoney(data.peakPrice) } : {}),
      ...(data.extraPlayerCharge !== undefined ? { extraPlayerCharge: roundMoney(data.extraPlayerCharge) } : {}),
      ...(data.overtimeRatePerInterval !== undefined
        ? { overtimeRatePerInterval: data.overtimeRatePerInterval === null ? null : roundMoney(data.overtimeRatePerInterval) }
        : {}),
    },
  })
  await recordAuditLog({
    actorId,
    action: 'GAMING_PACKAGE_UPDATED',
    entityType: 'GamingPackage',
    entityId: pkg.id,
    details: data,
  })
  return pkg
}

export async function listPricingRules() {
  return prisma.gamingPricingRule.findMany({
    orderBy: { gameType: 'asc' },
  })
}

export async function updatePricingRule(gameType, data, actorId) {
  const rule = await prisma.gamingPricingRule.upsert({
    where: { gameType },
    update: { ...data, isDemo: false },
    create: { gameType, ...data, isDemo: false },
  })
  await recordAuditLog({
    actorId,
    action: 'GAMING_PRICING_RULE_UPDATED',
    entityType: 'GamingPricingRule',
    entityId: rule.id,
    details: { gameType, ...data },
  })
  return rule
}

export async function listSessions({ status } = {}) {
  const where = status ? { status } : {}
  return prisma.gamingSession.findMany({
    where,
    include: sessionInclude,
    orderBy: [{ status: 'asc' }, { startedAt: 'desc' }],
    take: 80,
  })
}

export async function startSession(data, user) {
  const settings = await getBusinessSettings()
  const resource = data.resourceId
    ? await prisma.gamingResource.findUnique({ where: { id: data.resourceId } })
    : await prisma.gamingResource.findFirst({ where: { name: data.resourceLabel } })
  const resolvedLabel = resource?.name || data.resourceLabel
  if (!resolvedLabel) {
    throw new HttpError(400, 'Select a gaming table or console')
  }
  if (data.resourceId && !resource) {
    throw new HttpError(404, 'Gaming resource not found')
  }
  if (resource && resource.gameType !== data.gameType) {
    throw new HttpError(400, 'Selected game type does not match this resource')
  }
  if (resource && !resource.isActive) {
    throw new HttpError(400, `${resource.name} is currently disabled`)
  }

  let pkg = null
  let rule = null
  if (data.packageId) {
    pkg = await prisma.gamingPackage.findUnique({ where: { id: data.packageId } })
    if (!pkg || !pkg.isActive) {
      throw new HttpError(400, 'Selected gaming package is unavailable')
    }
    if (pkg.gameType !== data.gameType) {
      throw new HttpError(400, 'Selected package does not match the game type')
    }
  } else {
    pkg = await prisma.gamingPackage.findFirst({
      where: { gameType: data.gameType, isActive: true },
      orderBy: { displayOrder: 'asc' },
    })
    if (!pkg) {
      rule = await prisma.gamingPricingRule.findUnique({ where: { gameType: data.gameType } })
      if (!rule || !rule.isActive || rule.isDemo) {
        throw new HttpError(400, `No active package or pricing rule configured for ${data.gameType}`)
      }
    }
  }

  // Players beyond the package limit are always allowed; each extra player is
  // billed at the package's extra-player rate (or the house default) at settlement.

  const now = new Date()
  const peakApplied = Boolean(pkg && pkg.peakPrice && isPeakWindow(now, settings))
  const snapshotPrice = pkg
    ? (peakApplied ? toNumber(pkg.peakPrice) : toNumber(pkg.basePrice))
    : null

  return prisma.$transaction(async (tx) => {
    let reservation = null
    if (resource) {
      await tx.$queryRaw`SELECT "id" FROM "gaming_resources" WHERE "id" = ${resource.id} FOR UPDATE`
      const currentResource = await tx.gamingResource.findUnique({ where: { id: resource.id } })
      if (!currentResource?.isActive || currentResource.status === 'INACTIVE') {
        throw new HttpError(409, `${resolvedLabel} is currently disabled`)
      }
      const occupied = await tx.gamingSession.findFirst({
        where: { resourceId: resource.id, status: 'ACTIVE' },
        select: { id: true },
      })
      if (occupied) throw new HttpError(409, `${resolvedLabel} already has an active session`)

      if (data.reservationId) {
        reservation = await tx.gamingReservation.findUnique({ where: { id: data.reservationId } })
        if (
          !reservation
          || reservation.resourceId !== resource.id
          || reservation.status !== 'RESERVED'
          || currentResource.status !== 'RESERVED'
        ) {
          throw new HttpError(409, 'The reservation is no longer available for this resource')
        }
      } else if (currentResource.status !== 'AVAILABLE') {
        throw new HttpError(409, `${resolvedLabel} is ${currentResource.status.toLowerCase()}`)
      }
    } else {
      const occupied = await tx.gamingSession.findFirst({
        where: { resourceLabel: resolvedLabel, status: 'ACTIVE' },
        select: { id: true },
      })
      if (occupied) throw new HttpError(409, `${resolvedLabel} already has an active session`)
    }

    let targetTab = null
    if (data.billId) {
      targetTab = await tx.bill.findUnique({
        where: { id: data.billId },
        include: { payers: true, sessions: { select: { gameType: true } }, gamingSession: { select: { gameType: true } } },
      })
      if (!targetTab || targetTab.status === 'VOID') {
        throw new HttpError(400, 'Selected group tab is not available')
      }
      const tabGameSessions = [
        ...(targetTab.sessions || []),
        ...(targetTab.gamingSession ? [targetTab.gamingSession] : []),
      ]
      if (targetTab.tableId || !tabGameSessions.some((s) => s.gameType === data.gameType)) {
        throw new HttpError(400, `Only groups that played ${data.gameType.toLowerCase()} can be attached here`)
      }
    }

    if (!targetTab) {
      targetTab = await tx.bill.create({
        data: {
          billNumber: generateReferenceCode('TAB'),
          tabName: data.tabName?.trim() || data.playerGroup?.trim() || `${resolvedLabel} Group`,
          tableId: data.tableId || null,
          source: 'GROUP_TAB',
          status: 'UNPAID',
          subtotal: 0,
          total: 0,
          amountPaid: 0,
          createdById: user.id,
        },
        include: { payers: true },
      })
    }

    const session = await tx.gamingSession.create({
      data: {
        gameType: data.gameType,
        resourceId: resource?.id || null,
        resourceLabel: resolvedLabel,
        reservationId: reservation?.id || null,
        packageId: pkg?.id || null,
        packageNameSnapshot: pkg?.name || null,
        allottedMinutesSnapshot: pkg?.durationMinutes || null,
        maxPlayersSnapshot: pkg?.maxPlayers || null,
        controllerCountSnapshot: pkg?.controllerCount || null,
        extraPlayerChargeSnapshot: Number(pkg?.extraPlayerCharge || 0) > 0
          ? pkg.extraPlayerCharge
          : (pkg?.maxPlayers ? 50 : 0),
        overtimeRateSnapshot: pkg?.overtimeRatePerInterval || null,
        overtimeIntervalSnapshot: pkg?.overtimeIntervalMinutes || settings.overtimeRoundingMinutes || 15,
        peakApplied,
        playerGroup: data.playerGroup || targetTab.tabName || null,
        paymentResponsibility: data.paymentResponsibility,
        responsibilityLabel: data.responsibilityLabel || null,
        pricingModeSnapshot: pkg ? 'FIXED' : rule.pricingMode,
        ratePerIntervalSnapshot: pkg ? null : rule.ratePerInterval,
        billingIntervalMinutesSnapshot: pkg ? null : rule.billingIntervalMinutes,
        minimumChargeSnapshot: pkg ? null : rule.minimumCharge,
        fixedPriceSnapshot: pkg ? snapshotPrice : rule.fixedPrice,
        currentGameTitle: data.currentGameTitle || null,
        notes: data.notes || null,
        billId: targetTab.id,
        createdById: user.id,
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

    if (resource) {
      await tx.gamingResource.update({
        where: { id: resource.id },
        data: { status: 'PLAYING' },
      })
    }
    if (reservation) {
      await tx.gamingReservation.update({
        where: { id: reservation.id },
        data: { status: 'STARTED', startedAt: now },
      })
    }

    const existingPayerByName = new Map(
      targetTab.payers.map((payer) => [payer.name.toLocaleLowerCase(), payer]),
    )
    for (const player of session.players) {
      let payer = existingPayerByName.get(player.displayName.toLocaleLowerCase())
      if (!payer) {
        payer = await tx.billPayer.create({
          data: { billId: targetTab.id, name: player.displayName, allocated: 0 },
        })
        existingPayerByName.set(player.displayName.toLocaleLowerCase(), payer)
      }
      await tx.gamingPlayer.update({
        where: { id: player.id },
        data: { billPayerId: payer.id },
      })
    }

    if (data.allowPlayerOverride) {
      await recordAuditLog({
        actorId: user.id,
        action: 'PLAYER_LIMIT_OVERRIDE',
        entityType: 'GamingSession',
        entityId: session.id,
        details: { resourceLabel: resolvedLabel, playersCount: data.players.length, maxPlayers: pkg?.maxPlayers },
      }, tx)
    }

    return tx.gamingSession.findUnique({ where: { id: session.id }, include: sessionInclude })
  })
}

export async function switchSessionGame(sessionId, { gameTitle, adminOverride }, user) {
  const session = await prisma.gamingSession.findUnique({ where: { id: sessionId } })
  if (!session) throw new HttpError(404, 'Gaming session not found')
  if (session.status !== 'ACTIVE') throw new HttpError(400, 'Only active sessions can switch games')
  if (session.gameType !== 'PLAYSTATION') {
    throw new HttpError(400, 'Game switching applies only to PlayStation sessions')
  }

  if (session.gameSwitchesCount >= 1) {
    if (!adminOverride) {
      throw new HttpError(400, 'Only 1 game switch is allowed per session without administrator override')
    }
    if (!isAdminRole(user.role)) {
      throw new HttpError(403, 'Only an owner or manager can authorize additional PlayStation game switches')
    }
  }

  const updated = await prisma.gamingSession.update({
    where: { id: sessionId },
    data: {
      currentGameTitle: gameTitle,
      gameSwitchesCount: { increment: 1 },
      ...(adminOverride ? { gameSwitchOverrideById: user.id } : {}),
    },
    include: sessionInclude,
  })

  await recordAuditLog({
    actorId: user.id,
    action: adminOverride ? 'PS_GAME_SWITCH_OVERRIDE' : 'PS_GAME_SWITCH',
    entityType: 'GamingSession',
    entityId: sessionId,
    details: { gameTitle, switchNumber: updated.gameSwitchesCount },
  })

  return updated
}

export async function addSessionExtraCharge(sessionId, { amount, reason }, user) {
  const session = await prisma.gamingSession.findUnique({ where: { id: sessionId } })
  if (!session) throw new HttpError(404, 'Gaming session not found')
  if (session.status !== 'ACTIVE') {
    throw new HttpError(400, 'Add extra charges on the tab directly after a session has ended')
  }

  const nextTotal = roundMoney(toNumber(session.extraChargeTotal) + amount)
  const combinedReason = session.extraChargeReason ? `${session.extraChargeReason}; ${reason}` : reason
  const updated = await prisma.gamingSession.update({
    where: { id: sessionId },
    data: {
      extraChargeTotal: nextTotal,
      extraChargeReason: combinedReason,
    },
    include: sessionInclude,
  })

  await recordAuditLog({
    actorId: user.id,
    action: 'SESSION_EXTRA_CHARGE',
    entityType: 'GamingSession',
    entityId: sessionId,
    details: { amount, reason, nextTotal },
  })

  return updated
}

export async function addPlayerToSession(sessionId, { displayName, teamName = null, isResponsibleForCharge = false }, user) {
  const trimmedName = displayName.trim()
  const updated = await prisma.$transaction(async (tx) => {
    const session = await tx.gamingSession.findUnique({
      where: { id: sessionId },
      include: { players: true, tab: { include: { payers: true } }, bill: { include: { payers: true } } },
    })
    if (!session) throw new HttpError(404, 'Gaming session not found')
    if (session.status !== 'ACTIVE') {
      throw new HttpError(400, 'Players can only be added to an active gaming session')
    }
    const duplicate = session.players.some(
      (player) => player.displayName.trim().toLocaleLowerCase() === trimmedName.toLocaleLowerCase(),
    )
    if (duplicate) {
      throw new HttpError(409, `${trimmedName} is already in this session`)
    }

    const targetTab = session.tab || session.bill
    let billPayerId = null
    if (targetTab) {
      const existingPayer = targetTab.payers.find(
        (payer) => payer.name.trim().toLocaleLowerCase() === trimmedName.toLocaleLowerCase(),
      )
      const payer = existingPayer || await tx.billPayer.create({
        data: { billId: targetTab.id, name: trimmedName, allocated: 0 },
      })
      billPayerId = payer.id
    }

    await tx.gamingPlayer.create({
      data: {
        sessionId,
        billPayerId,
        displayName: trimmedName,
        teamName: teamName || null,
        isResponsibleForCharge: Boolean(isResponsibleForCharge),
      },
    })

    const nextCount = session.players.length + 1
    const maxPlayers = session.maxPlayersSnapshot ? Number(session.maxPlayersSnapshot) : null
    await recordAuditLog({
      actorId: user.id,
      action: maxPlayers && nextCount > maxPlayers ? 'SESSION_EXTRA_PLAYER_ADDED' : 'SESSION_PLAYER_ADDED',
      entityType: 'GamingSession',
      entityId: sessionId,
      details: {
        displayName: trimmedName,
        playerCount: nextCount,
        maxPlayers,
        extraPlayerChargeRate: maxPlayers && nextCount > maxPlayers
          ? (toNumber(session.extraPlayerChargeSnapshot) > 0 ? toNumber(session.extraPlayerChargeSnapshot) : 50)
          : 0,
      },
    }, tx)

    return tx.gamingSession.findUnique({ where: { id: sessionId }, include: sessionInclude })
  })

  return updated
}

export async function attachSessionToTab(sessionId, billId, userId) {
  return prisma.$transaction(async (tx) => {
    const [session, tab] = await Promise.all([
      tx.gamingSession.findUnique({ where: { id: sessionId }, include: { players: true } }),
      tx.bill.findUnique({ where: { id: billId }, include: { payers: true } }),
    ])
    if (!session) throw new HttpError(404, 'Gaming session not found')
    if (!tab || tab.status === 'VOID') throw new HttpError(404, 'Target tab not found')

    await tx.gamingSession.update({
      where: { id: sessionId },
      data: { billId: tab.id },
    })

    const existingPayerByName = new Map(tab.payers.map((p) => [p.name.toLocaleLowerCase(), p]))
    for (const player of session.players) {
      let payer = existingPayerByName.get(player.displayName.toLocaleLowerCase())
      if (!payer) {
        payer = await tx.billPayer.create({
          data: { billId: tab.id, name: player.displayName, allocated: 0 },
        })
        existingPayerByName.set(player.displayName.toLocaleLowerCase(), payer)
      }
      await tx.gamingPlayer.update({
        where: { id: player.id },
        data: { billPayerId: payer.id },
      })
    }

    await recordAuditLog({
      actorId: userId,
      action: 'SESSION_ATTACHED_TO_TAB',
      entityType: 'GamingSession',
      entityId: sessionId,
      details: { billId: tab.id, billNumber: tab.billNumber },
    }, tx)

    return tx.gamingSession.findUnique({ where: { id: sessionId }, include: sessionInclude })
  })
}

export async function endSession(sessionId, { notes, responsiblePlayerIds, extraChargeAmount = 0, extraChargeReason } = {}, userId) {
  const [existing, settings] = await Promise.all([
    prisma.gamingSession.findUnique({
      where: { id: sessionId },
      include: { players: true, bill: true, tab: true },
    }),
    getBusinessSettings(),
  ])

  if (!existing) throw new HttpError(404, 'Gaming session not found')
  if (existing.status !== 'ACTIVE') throw new HttpError(400, 'Only active gaming sessions can be ended')
  if (responsiblePlayerIds?.some((id) => !existing.players.some((player) => player.id === id))) {
    throw new HttpError(400, 'One or more selected payers are not players in this session')
  }

  let chosenPlayers = responsiblePlayerIds?.length
    ? existing.players.filter((player) => responsiblePlayerIds.includes(player.id))
    : existing.players.filter((player) => player.isResponsibleForCharge)
  if (!chosenPlayers.length && existing.paymentResponsibility === 'GROUP') {
    chosenPlayers = existing.players
  }

  const endedAt = new Date()
  const extraAmount = roundMoney(Number(extraChargeAmount || 0))
  const sessionForCalc = {
    ...existing,
    extraChargeTotal: roundMoney(toNumber(existing.extraChargeTotal) + extraAmount),
  }
  const calculation = calculateSessionCharge(sessionForCalc, endedAt, settings)
  const durationMinutes = calculation.elapsedMinutes
  const durationLabel = durationMinutes >= 60
    ? `${Math.floor(durationMinutes / 60)}h ${durationMinutes % 60}m`
    : `${durationMinutes}m`

  const billItems = []
  if (existing.packageId || (existing.pricingModeSnapshot === 'FIXED' && existing.allottedMinutesSnapshot)) {
    const pkgTitle = existing.packageNameSnapshot || existing.gameType
    billItems.push({
      type: 'GAMING',
      description: `${pkgTitle} · ${existing.resourceLabel} (${durationLabel})${existing.peakApplied ? ' [Peak]' : ''}`,
      quantity: 1,
      unitPrice: calculation.baseCharge,
      lineTotal: calculation.baseCharge,
    })
    if (calculation.extraPlayerCharge > 0) {
      billItems.push({
        type: 'GAMING',
        description: `Extra player fee (${calculation.extraPlayers} × ₹${calculation.extraPlayerRate.toFixed(2)})`,
        quantity: calculation.extraPlayers,
        unitPrice: calculation.extraPlayerRate,
        lineTotal: calculation.extraPlayerCharge,
      })
    }
    if (calculation.overtimeCharge > 0) {
      const interval = existing.overtimeIntervalSnapshot || settings.overtimeRoundingMinutes || 15
      billItems.push({
        type: 'GAMING',
        description: `Overtime (${calculation.overtimeMinutes} min · ${calculation.overtimeIntervals} × ${interval}m)`,
        quantity: calculation.overtimeIntervals,
        unitPrice: toNumber(existing.overtimeRateSnapshot),
        lineTotal: calculation.overtimeCharge,
      })
    }
  } else {
    const itemDescription = existing.pricingModeSnapshot === 'FIXED'
      ? `${existing.gameType} · ${existing.resourceLabel} · Fixed price · ${durationLabel}`
      : `${existing.gameType} · ${existing.resourceLabel} · ${durationLabel} · ${calculation.billableIntervals} × ₹${toNumber(calculation.invoiceUnitPrice).toFixed(2)} / ${existing.billingIntervalMinutesSnapshot} min`
    billItems.push({
      type: 'GAMING',
      description: itemDescription,
      quantity: calculation.billableIntervals,
      unitPrice: calculation.invoiceUnitPrice,
      lineTotal: calculation.invoiceBaseCharge,
    })
    const nonExtraAdj = roundMoney(calculation.adjustment - calculation.extraChargeTotal)
    if (nonExtraAdj !== 0) {
      billItems.push({
        type: 'GAMING',
        description: 'Minimum / rounding adjustment',
        quantity: 1,
        unitPrice: nonExtraAdj,
        lineTotal: nonExtraAdj,
      })
    }
  }

  if (calculation.extraChargeTotal > 0) {
    const reasonText = [existing.extraChargeReason, extraChargeReason].filter(Boolean).join('; ') || 'Damage / extra charge'
    billItems.push({
      type: 'ADJUSTMENT',
      description: `Session charge: ${reasonText}`,
      quantity: 1,
      unitPrice: calculation.extraChargeTotal,
      lineTotal: calculation.extraChargeTotal,
    })
  }

  return prisma.$transaction(async (tx) => {
    let bill = existing.tab || existing.bill
    if (!bill) {
      bill = await tx.bill.create({
        data: {
          billNumber: generateReferenceCode('TAB'),
          tabName: existing.playerGroup || `${existing.resourceLabel} Group`,
          source: 'GROUP_TAB',
          gamingSessionId: sessionId,
          status: 'UNPAID',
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
        const matchByName = billPayers.find((p) => p.name.toLocaleLowerCase() === player.displayName.toLocaleLowerCase())
        const payer = matchByName || await tx.billPayer.create({
          data: { billId: bill.id, name: player.displayName, allocated: 0 },
        })
        await tx.gamingPlayer.update({ where: { id: player.id }, data: { billPayerId: payer.id } })
        player.billPayerId = payer.id
        if (!matchByName) billPayers.push(payer)
      }
    }

    const responsiblePayerIds = chosenPlayers.map((player) => player.billPayerId).filter(Boolean)

    if (responsiblePlayerIds?.length) {
      await tx.gamingPlayer.updateMany({
        where: { sessionId },
        data: { isResponsibleForCharge: false },
      })
      await tx.gamingPlayer.updateMany({
        where: { sessionId, id: { in: chosenPlayers.map((p) => p.id) } },
        data: { isResponsibleForCharge: true },
      })
    }

    const updatedSession = await tx.gamingSession.update({
      where: { id: sessionId },
      data: {
        status: 'COMPLETED',
        endedAt,
        billId: bill.id,
        calculatedCharge: calculation.finalCharge,
        extraChargeTotal: calculation.extraChargeTotal,
        ...(extraChargeReason ? { extraChargeReason: [existing.extraChargeReason, extraChargeReason].filter(Boolean).join('; ') } : {}),
        ...(notes !== undefined ? { notes: notes || null } : {}),
      },
    })

    for (const item of billItems) {
      const assignmentData = responsiblePayerIds.length === 1
        ? { billPayerId: responsiblePayerIds[0] }
        : responsiblePayerIds.length > 1
          ? { payerShares: { create: calculateEqualPayerShares(item.lineTotal, responsiblePayerIds) } }
          : {}

      await tx.billItem.create({
        data: {
          billId: bill.id,
          ...item,
          ...assignmentData,
        },
      })
    }

    const updatedBill = await recalculateBillFinancials(tx, bill.id)
    if (existing.resourceId) {
      await tx.gamingResource.updateMany({
        where: { id: existing.resourceId, status: 'PLAYING' },
        data: { status: 'AVAILABLE' },
      })
    }
    return { session: updatedSession, bill: updatedBill }
  })
}

export async function cancelSession(sessionId, { notes } = {}, actorId = null) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.gamingSession.findUnique({ where: { id: sessionId } })
    if (!existing) throw new HttpError(404, 'Gaming session not found')
    if (existing.status !== 'ACTIVE') throw new HttpError(400, 'Only active gaming sessions can be cancelled')
    const updated = await tx.gamingSession.update({
      where: { id: sessionId },
      data: {
        status: 'CANCELLED',
        endedAt: new Date(),
        ...(notes !== undefined ? { notes: notes || null } : {}),
      },
      include: sessionInclude,
    })
    if (existing.resourceId) {
      await tx.gamingResource.updateMany({
        where: { id: existing.resourceId, status: 'PLAYING' },
        data: { status: 'AVAILABLE' },
      })
    }
    await recordAuditLog({
      actorId,
      action: 'GAMING_SESSION_CANCELLED',
      entityType: 'GamingSession',
      entityId: sessionId,
      details: { resourceLabel: existing.resourceLabel, notes },
    }, tx)
    return updated
  })
}
