import { prisma } from '../config/database.js'
import { env } from '../config/env.js'
import { HttpError } from '../utils/http-error.js'
import { roundMoney, toNumber } from '../utils/money.js'
import { getItemCategoryType } from '../utils/category-type.js'
import { getBusinessDate, getBusinessDayBounds, getBusinessPeriodBounds } from '../utils/time.js'
import { recordAuditLog } from './audit.service.js'
import { validateClosingOverride } from './day-closing-rules.js'
import { getBusinessSettings } from './settings.service.js'
import { isAdminRole } from '../config/roles.js'

export async function listExpenseCategories() {
  return prisma.expenseCategory.findMany({ orderBy: { name: 'asc' } })
}

export async function createExpenseCategory(name, actorId) {
  const category = await prisma.expenseCategory.create({ data: { name } })
  await recordAuditLog({
    actorId,
    action: 'EXPENSE_CATEGORY_CREATED',
    entityType: 'ExpenseCategory',
    entityId: category.id,
    details: { name },
  })
  return category
}

export async function updateExpenseCategory(id, data, actorId) {
  const category = await prisma.expenseCategory.update({ where: { id }, data })
  await recordAuditLog({
    actorId,
    action: 'EXPENSE_CATEGORY_UPDATED',
    entityType: 'ExpenseCategory',
    entityId: id,
    details: data,
  })
  return category
}

export async function listExpenses({ date, period, from, to } = {}) {
  const where = {}
  if (date) {
    const { start, end } = getBusinessDayBounds(date, env.BUSINESS_DAY_CUTOFF_HOUR)
    where.spentAt = { gte: start, lte: end }
  } else if (period) {
    const { start, end } = getBusinessPeriodBounds(period, {
      from,
      to,
      cutoffHour: env.BUSINESS_DAY_CUTOFF_HOUR,
    })
    where.spentAt = { gte: start, lte: end }
  }

  return prisma.expense.findMany({
    where,
    include: {
      category: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
    },
    orderBy: { spentAt: 'desc' },
    take: 500,
  })
}

export async function createExpense(data, user) {
  const settings = await getBusinessSettings()
  if (!isAdminRole(user.role) && !settings.staffCanRecordExpenses) {
    throw new HttpError(403, 'Staff expense entry is currently disabled by administrator settings')
  }

  const expense = await prisma.expense.create({
    data: {
      categoryId: data.categoryId,
      amount: roundMoney(data.amount),
      description: data.description?.trim() || null,
      method: data.method,
      spentAt: data.spentAt ? new Date(data.spentAt) : new Date(),
      createdById: user.id,
    },
    include: {
      category: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
    },
  })

  await recordAuditLog({
    actorId: user.id,
    action: 'EXPENSE_CREATED',
    entityType: 'Expense',
    entityId: expense.id,
    details: { amount: expense.amount, method: expense.method, description: expense.description },
  })

  return expense
}

export async function updateExpense(id, data, userId) {
  const updated = await prisma.expense.update({
    where: { id },
    data: {
      ...data,
      ...(data.amount !== undefined ? { amount: roundMoney(data.amount) } : {}),
      ...(data.spentAt !== undefined ? { spentAt: new Date(data.spentAt) } : {}),
      updatedById: userId,
    },
    include: {
      category: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
    },
  })
  await recordAuditLog({
    actorId: userId,
    action: 'EXPENSE_UPDATED',
    entityType: 'Expense',
    entityId: id,
    details: data,
  })
  return updated
}

export async function computeDaySummary(dateString) {
  const { start, end, businessDate } = getBusinessDayBounds(dateString, env.BUSINESS_DAY_CUTOFF_HOUR)

  const [
    salesBills,
    outstandingBills,
    payments,
    reversedPayments,
    expenses,
    endedUnpaidGamingSessions,
    activeGamingSessionsCount,
    existingClosing,
    previousClosing,
    settings,
  ] = await Promise.all([
    prisma.bill.findMany({
      where: {
        status: { not: 'VOID' },
        items: { some: { createdAt: { gte: start, lte: end } } },
      },
      include: {
        items: {
          where: { createdAt: { gte: start, lte: end } },
          include: {
            product: { include: { category: { select: { type: true } } } },
          },
        },
      },
    }),
    prisma.bill.findMany({
      where: {
        createdAt: { gte: start, lte: end },
        status: { in: ['UNPAID', 'PARTIALLY_PAID'] },
      },
      include: {
        payers: { select: { id: true, name: true, allocated: true } },
        gamingSession: {
          select: {
            gameType: true,
            resourceLabel: true,
            endedAt: true,
            players: {
              where: { isResponsibleForCharge: true },
              select: { displayName: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.payment.findMany({
      where: {
        createdAt: { gte: start, lte: end },
        status: 'SUCCEEDED',
        bill: { is: { status: { not: 'VOID' } } },
      },
      include: { bill: { select: { createdAt: true } } },
    }),
    prisma.payment.findMany({
      where: { reversedAt: { gte: start, lte: end }, status: 'REVERSED' },
    }),
    prisma.expense.findMany({
      where: { spentAt: { gte: start, lte: end } },
    }),
    prisma.gamingSession.findMany({
      where: {
        status: 'COMPLETED',
        endedAt: { gte: start, lte: end },
        OR: [
          { bill: { is: { status: { in: ['UNPAID', 'PARTIALLY_PAID'] } } } },
          { tab: { is: { status: { in: ['UNPAID', 'PARTIALLY_PAID'] } } } },
        ],
      },
      include: {
        players: {
          where: { isResponsibleForCharge: true },
          select: { displayName: true },
        },
        bill: {
          select: {
            billNumber: true,
            status: true,
            total: true,
            amountPaid: true,
            payers: { select: { name: true } },
          },
        },
        tab: {
          select: {
            billNumber: true,
            status: true,
            total: true,
            amountPaid: true,
            payers: { select: { name: true } },
          },
        },
      },
      orderBy: { endedAt: 'asc' },
    }),
    prisma.gamingSession.count({ where: { status: 'ACTIVE' } }),
    prisma.dayClosing.findUnique({
      where: { businessDate },
      include: { closedBy: { select: { id: true, name: true } } },
    }),
    prisma.dayClosing.findFirst({
      where: { businessDate: { lt: businessDate }, status: 'CLOSED' },
      orderBy: { businessDate: 'desc' },
      select: { businessDate: true, actualCashCounted: true },
    }),
    getBusinessSettings(),
  ])

  let gamingSales = 0
  let foodSales = 0
  let beverageSales = 0
  let snackSales = 0
  let cigaretteSales = 0
  let otherSales = 0
  let totalSales = 0
  let outstanding = 0

  for (const bill of salesBills) {
    for (const item of bill.items) {
      const amount = toNumber(item.lineTotal)
      totalSales = roundMoney(totalSales + amount)
      const categoryType = getItemCategoryType(item)
      if (categoryType === 'GAMING') gamingSales = roundMoney(gamingSales + amount)
      else if (categoryType === 'FOOD') foodSales = roundMoney(foodSales + amount)
      else if (categoryType === 'BEVERAGE') beverageSales = roundMoney(beverageSales + amount)
      else if (categoryType === 'SNACK') snackSales = roundMoney(snackSales + amount)
      else if (categoryType === 'CIGARETTE') cigaretteSales = roundMoney(cigaretteSales + amount)
      else otherSales = roundMoney(otherSales + amount)
    }
  }

  const visibleOutstandingBills = outstandingBills.map((bill) => {
    const remaining = roundMoney(Math.max(0, toNumber(bill.total) - toNumber(bill.amountPaid)))
    outstanding = roundMoney(outstanding + remaining)
    return {
      id: bill.id,
      billNumber: bill.billNumber,
      tabName: bill.tabName,
      source: bill.source,
      status: bill.status,
      total: toNumber(bill.total),
      amountPaid: toNumber(bill.amountPaid),
      remaining,
      payerNames: bill.payers.map((payer) => payer.name),
      gamingSession: bill.gamingSession
        ? `${bill.gamingSession.gameType} · ${bill.gamingSession.resourceLabel}`
        : null,
      responsiblePayerNames: bill.gamingSession?.players.map((player) => player.displayName) || [],
    }
  })

  let cashCollected = 0
  let upiCollected = 0
  let cardCollected = 0
  let collectedFromTodayBills = 0
  let collectedFromOldDues = 0
  const businessDateString = businessDate.toISOString().slice(0, 10)
  for (const payment of payments) {
    const amount = toNumber(payment.amount)
    if (payment.method === 'CASH') cashCollected = roundMoney(cashCollected + amount)
    else if (payment.method === 'UPI') upiCollected = roundMoney(upiCollected + amount)
    else cardCollected = roundMoney(cardCollected + amount)

    // Separate payments made against today's bills from recoveries of older
    // unpaid dues (udhari), so the UI can show why collections can exceed sales.
    const billBusinessDate = getBusinessDate(
      payment.bill.createdAt,
      env.BUSINESS_DAY_CUTOFF_HOUR,
    )
    if (billBusinessDate === businessDateString) {
      collectedFromTodayBills = roundMoney(collectedFromTodayBills + amount)
    } else {
      collectedFromOldDues = roundMoney(collectedFromOldDues + amount)
    }
  }

  let totalExpenses = 0
  let cashExpenses = 0
  let upiExpenses = 0
  let cardExpenses = 0
  for (const expense of expenses) {
    const amount = toNumber(expense.amount)
    totalExpenses = roundMoney(totalExpenses + amount)
    if (expense.method === 'CASH') cashExpenses = roundMoney(cashExpenses + amount)
    else if (expense.method === 'UPI') upiExpenses = roundMoney(upiExpenses + amount)
    else cardExpenses = roundMoney(cardExpenses + amount)
  }

  const cashRefunds = roundMoney(reversedPayments
    .filter((payment) => payment.method === 'CASH')
    .reduce((sum, payment) => sum + toNumber(payment.amount), 0))

  const openingCash = existingClosing
    ? toNumber(existingClosing.openingCash)
    : (previousClosing ? toNumber(previousClosing.actualCashCounted) : toNumber(settings.defaultOpeningCash))
  const cashExpected = roundMoney(openingCash + cashCollected - cashExpenses - cashRefunds)

  return {
    businessDate: businessDate.toISOString().slice(0, 10),
    businessDayCutoffHour: env.BUSINESS_DAY_CUTOFF_HOUR,
    gamingSales,
    foodSales,
    beverageSales,
    snackSales,
    // Food and Snacks are surfaced together as a single "Food & Snacks" bucket.
    foodSnackSales: roundMoney(foodSales + snackSales),
    cigaretteSales,
    otherSales,
    totalSales,
    activeGamingSessionsCount,
    outstandingBills: visibleOutstandingBills,
    endedUnpaidGamingSessions: endedUnpaidGamingSessions.map((session) => {
      const linkedBill = session.tab || session.bill
      return {
        id: session.id,
        gameType: session.gameType,
        resourceLabel: session.resourceLabel,
        endedAt: session.endedAt,
        billNumber: linkedBill.billNumber,
        billStatus: linkedBill.status,
        total: toNumber(linkedBill.total),
        amountPaid: toNumber(linkedBill.amountPaid),
        remaining: roundMoney(Math.max(0, toNumber(linkedBill.total) - toNumber(linkedBill.amountPaid))),
        responsiblePayerNames: session.players.map((player) => player.displayName),
        payerNames: linkedBill.payers.map((payer) => payer.name),
      }
    }),
    cashCollected,
    upiCollected,
    cardCollected,
    collectedFromTodayBills,
    collectedFromOldDues,
    outstanding,
    totalExpenses,
    cashExpenses,
    upiExpenses,
    cardExpenses,
    expenseCount: expenses.length,
    cashRefunds,
    openingCash,
    cashExpected,
    existingClosing,
  }
}

export async function listDayClosings() {
  return prisma.dayClosing.findMany({
    include: { closedBy: { select: { id: true, name: true } } },
    orderBy: { businessDate: 'desc' },
    take: 30,
  })
}

export async function createDayClosing(
  { businessDate, actualCashCounted, openingCash, discrepancyReason, overrideReason },
  userId,
) {
  const summary = await computeDaySummary(businessDate)
  if (summary.existingClosing && summary.existingClosing.status !== 'REOPENED') {
    throw new HttpError(409, `Day closing for ${businessDate} has already been recorded`)
  }
  validateClosingOverride(summary.endedUnpaidGamingSessions, overrideReason)

  const { businessDate: dateRecord } = getBusinessDayBounds(businessDate, env.BUSINESS_DAY_CUTOFF_HOUR)
  const normalizedOpeningCash = roundMoney(openingCash !== undefined ? openingCash : summary.openingCash)
  const normalizedCashExpected = roundMoney(normalizedOpeningCash + summary.cashCollected - summary.cashExpenses - summary.cashRefunds)
  const cashDifference = roundMoney(actualCashCounted - normalizedCashExpected)

  if (Math.abs(cashDifference) > 0.01 && (!discrepancyReason || discrepancyReason.trim().length < 3)) {
    throw new HttpError(400, 'Provide a reason for the cash drawer discrepancy')
  }

  const payload = {
    status: 'CLOSED',
    gamingSales: summary.gamingSales,
    foodSales: summary.foodSales,
    beverageSales: summary.beverageSales,
    snackSales: summary.snackSales,
    cigaretteSales: summary.cigaretteSales,
    otherSales: summary.otherSales,
    totalSales: summary.totalSales,
    openingCash: normalizedOpeningCash,
    cashCollected: summary.cashCollected,
    upiCollected: summary.upiCollected,
    cardCollected: summary.cardCollected,
    outstanding: summary.outstanding,
    totalExpenses: summary.totalExpenses,
    cashExpenses: summary.cashExpenses,
    upiExpenses: summary.upiExpenses,
    cardExpenses: summary.cardExpenses,
    cashRefunds: summary.cashRefunds,
    cashExpected: normalizedCashExpected,
    actualCashCounted: roundMoney(actualCashCounted),
    cashDifference,
    discrepancyReason: discrepancyReason?.trim() || null,
    overrideReason: overrideReason?.trim() || null,
    closedById: userId,
  }

  const closing = summary.existingClosing
    ? await prisma.$transaction(async (tx) => {
        await tx.dayClosingCorrection.create({
          data: {
            dayClosingId: summary.existingClosing.id,
            previousCashCount: summary.existingClosing.actualCashCounted,
            actualCashCounted: roundMoney(actualCashCounted),
            reason: discrepancyReason?.trim() || overrideReason?.trim() || 'Re-closed after reopening',
            correctedById: userId,
          },
        })
        return tx.dayClosing.update({
          where: { id: summary.existingClosing.id },
          data: payload,
          include: { closedBy: { select: { id: true, name: true } } },
        })
      })
    : await prisma.dayClosing.create({
        data: { businessDate: dateRecord, ...payload },
        include: { closedBy: { select: { id: true, name: true } } },
      })

  await recordAuditLog({
    actorId: userId,
    action: 'DAY_CLOSED',
    entityType: 'DayClosing',
    entityId: closing.id,
    details: { businessDate, actualCashCounted, cashExpected: normalizedCashExpected, cashDifference },
  })

  return closing
}

export async function reopenDayClosing(id, { reopenReason }, userId) {
  const existing = await prisma.dayClosing.findUnique({ where: { id } })
  if (!existing) throw new HttpError(404, 'Day closing record not found')
  if (existing.status === 'REOPENED') {
    throw new HttpError(400, 'This business date is already reopened')
  }

  const updated = await prisma.dayClosing.update({
    where: { id },
    data: {
      status: 'REOPENED',
      reopenedAt: new Date(),
      reopenedById: userId,
      reopenReason,
    },
    include: { closedBy: { select: { id: true, name: true } } },
  })

  await recordAuditLog({
    actorId: userId,
    action: 'DAY_CLOSING_REOPENED',
    entityType: 'DayClosing',
    entityId: id,
    details: { businessDate: existing.businessDate.toISOString().slice(0, 10), reopenReason },
  })

  return updated
}
