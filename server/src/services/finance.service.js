import { prisma } from '../config/database.js'
import { env } from '../config/env.js'
import { HttpError } from '../utils/http-error.js'
import { roundMoney, toNumber } from '../utils/money.js'
import { getItemCategoryType } from '../utils/category-type.js'
import { getBusinessDayBounds } from '../utils/time.js'

export async function listExpenseCategories() {
  return prisma.expenseCategory.findMany({ orderBy: { name: 'asc' } })
}

export async function createExpenseCategory(name) {
  return prisma.expenseCategory.create({ data: { name } })
}

export async function listExpenses({ date } = {}) {
  const where = {}
  if (date) {
    const { start, end } = getBusinessDayBounds(date, env.BUSINESS_DAY_CUTOFF_HOUR)
    where.spentAt = { gte: start, lte: end }
  }

  return prisma.expense.findMany({
    where,
    include: {
      category: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
    },
    orderBy: { spentAt: 'desc' },
    take: 80,
  })
}

export async function createExpense(data, userId) {
  return prisma.expense.create({
    data: {
      categoryId: data.categoryId,
      amount: roundMoney(data.amount),
      description: data.description,
      method: data.method,
      spentAt: data.spentAt ? new Date(data.spentAt) : new Date(),
      createdById: userId,
    },
    include: {
      category: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
    },
  })
}

export async function updateExpense(id, data, userId) {
  return prisma.expense.update({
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
}

export async function computeDaySummary(dateString) {
  const { start, end, businessDate } = getBusinessDayBounds(dateString, env.BUSINESS_DAY_CUTOFF_HOUR)

  const [bills, payments, reversedPayments, expenses, existingClosing] = await Promise.all([
    prisma.bill.findMany({
      where: { createdAt: { gte: start, lte: end }, status: { not: 'VOID' } },
      include: {
        items: {
          include: {
            product: { include: { category: { select: { type: true } } } },
          },
        },
      },
    }),
    prisma.payment.findMany({
      where: { createdAt: { gte: start, lte: end }, status: 'SUCCEEDED' },
    }),
    prisma.payment.findMany({
      where: { reversedAt: { gte: start, lte: end }, status: 'REVERSED' },
    }),
    prisma.expense.findMany({
      where: { spentAt: { gte: start, lte: end } },
    }),
    prisma.dayClosing.findUnique({
      where: { businessDate },
      include: { closedBy: { select: { id: true, name: true } } },
    }),
  ])

  let gamingSales = 0
  let foodSales = 0
  let beverageSales = 0
  let cigaretteSales = 0
  let otherSales = 0
  let totalSales = 0
  let outstanding = 0

  for (const bill of bills) {
    const billTotal = toNumber(bill.total)
    const billPaid = toNumber(bill.amountPaid)
    totalSales = roundMoney(totalSales + billTotal)
    outstanding = roundMoney(outstanding + Math.max(0, billTotal - billPaid))

    for (const item of bill.items) {
      const amount = toNumber(item.lineTotal)
      const categoryType = getItemCategoryType(item)
      if (categoryType === 'GAMING') {
        gamingSales = roundMoney(gamingSales + amount)
      } else if (categoryType === 'FOOD') {
        foodSales = roundMoney(foodSales + amount)
      } else if (categoryType === 'BEVERAGE') {
        beverageSales = roundMoney(beverageSales + amount)
      } else if (categoryType === 'CIGARETTE') {
        cigaretteSales = roundMoney(cigaretteSales + amount)
      } else {
        otherSales = roundMoney(otherSales + amount)
      }
    }
  }

  let cashCollected = 0
  let upiCollected = 0
  let cardCollected = 0
  for (const payment of payments) {
    const amount = toNumber(payment.amount)
    if (payment.method === 'CASH') cashCollected = roundMoney(cashCollected + amount)
    else if (payment.method === 'UPI') upiCollected = roundMoney(upiCollected + amount)
    else cardCollected = roundMoney(cardCollected + amount)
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
  const openingCash = toNumber(existingClosing?.openingCash)
  const cashExpected = roundMoney(openingCash + cashCollected - cashExpenses - cashRefunds)

  return {
    businessDate: businessDate.toISOString().slice(0, 10),
    businessDayCutoffHour: env.BUSINESS_DAY_CUTOFF_HOUR,
    gamingSales,
    foodSales,
    beverageSales,
    cigaretteSales,
    otherSales,
    totalSales,
    cashCollected,
    upiCollected,
    cardCollected,
    outstanding,
    totalExpenses,
    cashExpenses,
    upiExpenses,
    cardExpenses,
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

export async function createDayClosing({ businessDate, actualCashCounted, openingCash = 0 }, userId) {
  const summary = await computeDaySummary(businessDate)
  if (summary.existingClosing) {
    throw new HttpError(409, `Day closing for ${businessDate} has already been recorded`)
  }

  const { businessDate: dateRecord } = getBusinessDayBounds(businessDate, env.BUSINESS_DAY_CUTOFF_HOUR)
  const normalizedOpeningCash = roundMoney(openingCash)
  const normalizedCashExpected = roundMoney(normalizedOpeningCash + summary.cashCollected - summary.cashExpenses - summary.cashRefunds)
  const cashDifference = roundMoney(actualCashCounted - normalizedCashExpected)

  return prisma.dayClosing.create({
    data: {
      businessDate: dateRecord,
      gamingSales: summary.gamingSales,
      foodSales: summary.foodSales,
      beverageSales: summary.beverageSales,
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
      closedById: userId,
    },
    include: { closedBy: { select: { id: true, name: true } } },
  })
}
