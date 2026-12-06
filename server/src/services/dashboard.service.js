import { prisma } from '../config/database.js'
import { env } from '../config/env.js'
import { listProducts } from './catalog.service.js'
import { computeDaySummary } from './finance.service.js'
import { getBusinessDate } from '../utils/time.js'

export async function getDashboardOverview() {
  const today = getBusinessDate(new Date(), env.BUSINESS_DAY_CUTOFF_HOUR)
  const [activeSessions, pendingOrders, unpaidBills, lowStockProducts, todaySummary] = await Promise.all([
    prisma.gamingSession.findMany({
      where: { status: 'ACTIVE' },
      include: { players: true },
      orderBy: { startedAt: 'asc' },
    }),
    prisma.order.count({
      where: { status: { in: ['PENDING', 'PREPARING'] } },
    }),
    prisma.bill.findMany({
      where: { status: { in: ['UNPAID', 'PARTIALLY_PAID'] } },
      select: { id: true, total: true, amountPaid: true },
    }),
    listProducts({ lowStockOnly: true }),
    computeDaySummary(today),
  ])

  const unpaidBalance = unpaidBills.reduce(
    (sum, b) => sum + Math.max(0, Number(b.total) - Number(b.amountPaid)),
    0,
  )

  return {
    activeSessions,
    pendingOrdersCount: pendingOrders,
    unpaidBillsCount: unpaidBills.length,
    unpaidBalance,
    lowStockProducts,
    todaySummary,
  }
}
