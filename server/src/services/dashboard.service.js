import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { computeDaySummary } from "./finance.service.js";
import { buildSalesTrend } from "./dashboard-calculations.js";
import { getBusinessDate, getBusinessDayBounds } from "../utils/time.js";

export async function getDashboardOverview() {
  const today = getBusinessDate(new Date(), env.BUSINESS_DAY_CUTOFF_HOUR);
  const firstTrendDate = new Date(`${today}T00:00:00.000Z`);
  firstTrendDate.setUTCDate(firstTrendDate.getUTCDate() - 6);
  const firstTrendDateString = firstTrendDate.toISOString().slice(0, 10);
  const { start } = getBusinessDayBounds(
    firstTrendDateString,
    env.BUSINESS_DAY_CUTOFF_HOUR,
  );
  const { end } = getBusinessDayBounds(today, env.BUSINESS_DAY_CUTOFF_HOUR);
  const [activeSessions, pendingOrders, unpaidBills, todaySummary, trendItems] =
    await Promise.all([
      prisma.gamingSession.findMany({
        where: { status: "ACTIVE" },
        include: { players: true },
        orderBy: { startedAt: "asc" },
      }),
      prisma.order.count({
        where: { status: { in: ["PENDING", "PREPARING"] } },
      }),
      prisma.bill.findMany({
        where: {
          status: { in: ["UNPAID", "PARTIALLY_PAID"] },
          // Running tabs are not payable bills yet — keep them out of the
          // unpaid count until their session is stopped.
          NOT: {
            OR: [
              { sessions: { some: { status: "ACTIVE" } } },
              { gamingSession: { is: { status: "ACTIVE" } } },
            ],
          },
        },
        select: { id: true, total: true, amountPaid: true },
      }),
      computeDaySummary(today),
      prisma.billItem.findMany({
        where: {
          createdAt: { gte: start, lte: end },
          bill: { is: { status: { not: "VOID" } } },
        },
        select: { createdAt: true, lineTotal: true },
      }),
    ]);

  const unpaidBalance = unpaidBills.reduce(
    (sum, b) => sum + Math.max(0, Number(b.total) - Number(b.amountPaid)),
    0,
  );

  return {
    activeSessions,
    pendingOrdersCount: pendingOrders,
    unpaidBillsCount: unpaidBills.length,
    unpaidBalance,
    todaySummary,
    salesTrend: buildSalesTrend(
      trendItems,
      today,
      env.BUSINESS_DAY_CUTOFF_HOUR,
    ),
  };
}
