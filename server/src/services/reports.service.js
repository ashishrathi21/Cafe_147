import XLSX from "xlsx";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { HttpError } from "../utils/http-error.js";
import { roundMoney, toNumber } from "../utils/money.js";
import { getItemCategoryType } from "../utils/category-type.js";
import { getBusinessDate, getBusinessPeriodBounds } from "../utils/time.js";
import {
  calculateReportSummary,
  getBillPaymentMethodLabel,
} from "./report-calculations.js";

const DATE_TIME_FORMAT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

const DATE_FORMAT = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC" });

const SALES_CATEGORIES = new Set([
  "overall",
  "gaming",
  "food",
  "beverage",
  "snack",
  "cigarette",
  "other",
]);

const CATEGORY_TITLES = {
  expense: "Expenses",
  payment: "Payment Collections",
  outstanding: "Outstanding",
  closing: "Day Closings",
};

function formatStamp(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : DATE_TIME_FORMAT.format(date);
}

function formatDay(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : DATE_FORMAT.format(date);
}

function salesDetailRows(bills, categoryFilter) {
  return bills.flatMap((bill) =>
    bill.items
      .filter(
        (item) =>
          !categoryFilter ||
          getItemCategoryType(item).toLowerCase() === categoryFilter,
      )
      .map((item) => {
        const payerNames = item.billPayer
          ? [item.billPayer.name]
          : item.payerShares.map((share) => share.billPayer.name);
        return {
          Date: formatStamp(item.createdAt),
          "Bill No": bill.billNumber,
          Table: bill.table?.name || "",
          Category:
            item.type === "GAMING"
              ? "Gaming"
              : item.product?.category?.name || "Other",
          Item: item.description,
          Qty: toNumber(item.quantity),
          "Amount (₹)": toNumber(item.lineTotal),
          "Payment Method": getBillPaymentMethodLabel(bill),
          Payer:
            payerNames.join(", ") ||
            bill.order?.reference ||
            bill.payers.map((payer) => payer.name).join(", "),
          Staff: bill.createdBy?.name || "",
          Status: bill.status,
        };
      }),
  );
}

function paymentRows(payments) {
  return payments.map((payment) => ({
    Date: formatStamp(payment.createdAt),
    "Bill No": payment.bill.billNumber,
    Payer: payment.billPayer?.name || "Unassigned",
    Method: payment.method,
    "Amount (₹)": toNumber(payment.amount),
    Status: payment.status,
    Reference: payment.reversalReason || payment.reference || "",
    "Received By": payment.receivedBy.name,
  }));
}

function voidAndReversalRows(voidBills, reversedPayments) {
  return [
    ...voidBills.map((bill) => ({
      Date: formatStamp(bill.createdAt),
      Type: "Void Bill",
      "Bill No": bill.billNumber,
      Payer: bill.payers.map((payer) => payer.name).join(", "),
      Method: "",
      "Amount (₹)": toNumber(bill.total),
      Status: bill.status,
      Reason: "Voided bill",
    })),
    ...reversedPayments.map((payment) => ({
      Date: formatStamp(payment.reversedAt || payment.createdAt),
      Type: "Reversed Payment",
      "Bill No": payment.bill.billNumber,
      Payer: payment.billPayer?.name || "Unassigned",
      Method: payment.method,
      "Amount (₹)": toNumber(payment.amount),
      Status: payment.status,
      Reason: payment.reversalReason || "",
    })),
  ];
}

function expenseDetailRows(expenses) {
  return expenses.map((expense) => ({
    Date: formatStamp(expense.spentAt),
    Category: expense.category.name,
    Description: expense.description,
    "Amount (₹)": toNumber(expense.amount),
    Method: expense.method,
    Staff: expense.createdBy.name,
  }));
}

function closingDetailRows(closings) {
  return closings.map((closing) => ({
    Date: formatDay(closing.businessDate),
    "Total Sales (₹)": toNumber(closing.totalSales),
    "Cash Collected (₹)": toNumber(closing.cashCollected),
    "UPI Collected (₹)": toNumber(closing.upiCollected),
    "Card Collected (₹)": toNumber(closing.cardCollected),
    "Expected Cash (₹)": toNumber(closing.cashExpected),
    "Counted Cash (₹)": toNumber(closing.actualCashCounted),
    "Difference (₹)": toNumber(closing.cashDifference),
    Status: closing.status || "CLOSED",
    "Closed By": closing.closedBy.name,
  }));
}

export async function getLedgerData({
  period,
  from,
  to,
  method,
  status,
  tableId,
  search,
}) {
  let reportBounds;
  try {
    reportBounds = getBusinessPeriodBounds(period || "today", {
      from,
      to,
      cutoffHour: env.BUSINESS_DAY_CUTOFF_HOUR,
    });
  } catch (error) {
    if (error instanceof RangeError) throw new HttpError(400, error.message);
    throw error;
  }
  const dateRange = { gte: reportBounds.start, lte: reportBounds.end };
  const [
    bills,
    payments,
    outstandingBills,
    expenses,
    voidBills,
    reversedPayments,
  ] = await Promise.all([
    prisma.bill.findMany({
      where: {
        status: status ? status : { not: "VOID" },
        ...(tableId ? { tableId } : {}),
        items: { some: { createdAt: dateRange } },
      },
      include: {
        table: { select: { id: true, name: true } },
        items: {
          where: { createdAt: dateRange },
          include: {
            product: { include: { category: true } },
            billPayer: true,
            payerShares: { include: { billPayer: true } },
          },
        },
        payers: true,
        payments: {
          where: { status: "SUCCEEDED" },
          select: { method: true, status: true },
        },
        order: { select: { reference: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.payment.findMany({
      where: { createdAt: dateRange },
      include: {
        bill: { select: { billNumber: true, status: true } },
        billPayer: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.bill.findMany({
      where: {
        status: { in: ["UNPAID", "PARTIALLY_PAID"] },
        createdAt: dateRange,
      },
      select: { total: true, amountPaid: true },
    }),
    prisma.expense.findMany({
      where: { spentAt: dateRange },
      select: { amount: true, method: true },
    }),
    prisma.bill.count({ where: { status: "VOID", createdAt: dateRange } }),
    prisma.payment.count({
      where: {
        status: "REVERSED",
        OR: [{ createdAt: dateRange }, { reversedAt: dateRange }],
      },
    }),
  ]);

  const categoryTotals = {
    GAMING: 0,
    FOOD: 0,
    BEVERAGE: 0,
    SNACK: 0,
    CIGARETTE: 0,
    OTHER: 0,
  };
  const salesByPeriod = {};
  let totalSales = 0;

  let rows = bills.flatMap((bill) =>
    bill.items.map((item) => {
      const categoryType = getItemCategoryType(item);
      const amount = toNumber(item.lineTotal);
      categoryTotals[categoryType] = roundMoney(
        (categoryTotals[categoryType] || 0) + amount,
      );
      totalSales = roundMoney(totalSales + amount);
      const businessDate = getBusinessDate(
        item.createdAt,
        env.BUSINESS_DAY_CUTOFF_HOUR,
      );
      const periodKey =
        period === "year" ? businessDate.slice(0, 7) : businessDate;
      salesByPeriod[periodKey] = roundMoney(
        (salesByPeriod[periodKey] || 0) + amount,
      );
      const payerNames = item.billPayer
        ? [item.billPayer.name]
        : item.payerShares.map((share) => share.billPayer.name);
      return {
        date: item.createdAt,
        billNumber: bill.billNumber,
        tabName: bill.tabName || "",
        tableName: bill.table?.name || "",
        description: item.description,
        categoryType,
        quantity: toNumber(item.quantity),
        amount,
        payer:
          payerNames.join(", ") ||
          bill.order?.reference ||
          bill.payers.map((payer) => payer.name).join(", "),
        method: getBillPaymentMethodLabel(bill),
        status: bill.status,
      };
    }),
  );

  if (method) {
    rows = rows.filter((row) => row.method.includes(method));
  }
  if (search) {
    const q = search.trim().toLowerCase();
    rows = rows.filter(
      (row) =>
        row.billNumber.toLowerCase().includes(q) ||
        row.description.toLowerCase().includes(q) ||
        row.payer.toLowerCase().includes(q) ||
        row.tabName.toLowerCase().includes(q) ||
        row.tableName.toLowerCase().includes(q),
    );
  }

  const paymentTotals = { CASH: 0, UPI: 0, CREDIT_CARD: 0 };
  for (const payment of payments) {
    if (payment.status !== "SUCCEEDED" || payment.bill.status === "VOID")
      continue;
    paymentTotals[payment.method] = roundMoney(
      (paymentTotals[payment.method] || 0) + toNumber(payment.amount),
    );
  }
  const totalExpenses = roundMoney(
    expenses.reduce((sum, expense) => sum + toNumber(expense.amount), 0),
  );

  return {
    period: period || "today",
    from: reportBounds.start,
    to: reportBounds.end,
    totalSales,
    categoryTotals,
    paymentTotals,
    totalExpenses,
    operatingSurplus: roundMoney(totalSales - totalExpenses),
    net: roundMoney(totalSales - totalExpenses),
    salesByPeriod,
    outstanding: roundMoney(
      outstandingBills.reduce(
        (sum, bill) =>
          sum + Math.max(0, toNumber(bill.total) - toNumber(bill.amountPaid)),
        0,
      ),
    ),
    rows,
    exceptions: { voidBills, reversedPayments },
  };
}

export async function generateReport({ category, period, from, to, format }) {
  const allowed = [
    "overall",
    "gaming",
    "food",
    "beverage",
    "snack",
    "cigarette",
    "other",
    "expense",
    "payment",
    "outstanding",
    "closing",
  ];
  if (!allowed.includes(category))
    throw new HttpError(400, "Unknown report category");
  let reportBounds;
  try {
    reportBounds = getBusinessPeriodBounds(period || "custom", {
      from,
      to,
      cutoffHour: env.BUSINESS_DAY_CUTOFF_HOUR,
    });
  } catch (error) {
    if (error instanceof RangeError) throw new HttpError(400, error.message);
    throw error;
  }
  const { start, end } = reportBounds;
  const dateRange = { gte: start, lte: end };

  const [
    bills,
    outstandingBills,
    payments,
    reversedPayments,
    expenses,
    voidBills,
  ] = await Promise.all([
    prisma.bill.findMany({
      where: {
        status: { not: "VOID" },
        items: { some: { createdAt: dateRange } },
      },
      include: {
        table: { select: { name: true } },
        items: {
          where: { createdAt: dateRange },
          include: {
            product: { include: { category: true } },
            billPayer: true,
            payerShares: { include: { billPayer: true } },
          },
        },
        payers: true,
        payments: {
          where: { status: "SUCCEEDED" },
          select: { method: true, status: true },
        },
        order: { select: { reference: true } },
        createdBy: { select: { name: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.bill.findMany({
      where: {
        status: { in: ["UNPAID", "PARTIALLY_PAID"] },
        createdAt: dateRange,
      },
      include: { payers: true, createdBy: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.payment.findMany({
      where: { createdAt: dateRange },
      include: {
        bill: { select: { billNumber: true, status: true } },
        billPayer: { select: { name: true } },
        receivedBy: { select: { name: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.payment.findMany({
      where: {
        status: "REVERSED",
        OR: [{ createdAt: dateRange }, { reversedAt: dateRange }],
      },
      include: {
        bill: { select: { billNumber: true } },
        billPayer: { select: { name: true } },
      },
      orderBy: { reversedAt: "asc" },
    }),
    prisma.expense.findMany({
      where: { spentAt: dateRange },
      include: { category: true, createdBy: { select: { name: true } } },
      orderBy: { spentAt: "asc" },
    }),
    prisma.bill.findMany({
      where: { status: "VOID", createdAt: dateRange },
      include: { payers: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const summaryRows = calculateReportSummary({
    bills,
    payments,
    expenses,
    outstandingBills,
    period,
    businessDateForInstant: (date) =>
      getBusinessDate(date, env.BUSINESS_DAY_CUTOFF_HOUR),
  });
  const exceptions = voidAndReversalRows(voidBills, reversedPayments);
  let detailRows;

  if (category === "expense") {
    detailRows = expenseDetailRows(expenses);
  } else if (category === "payment") {
    detailRows = paymentRows(payments);
  } else if (category === "outstanding") {
    detailRows = outstandingBills.map((bill) => ({
      Date: formatStamp(bill.createdAt),
      "Bill No": bill.billNumber,
      Category: bill.source,
      Description: "Outstanding balance",
      "Amount (₹)": roundMoney(toNumber(bill.total) - toNumber(bill.amountPaid)),
      "Payment Method": "",
      Payer: bill.payers.map((payer) => payer.name).join(", "),
      Staff: bill.createdBy.name,
      Status: bill.status,
    }));
  } else if (category === "closing") {
    const closingDateRange = {
      gte: new Date(
        `${getBusinessDate(start, env.BUSINESS_DAY_CUTOFF_HOUR)}T00:00:00.000Z`,
      ),
      lte: new Date(
        `${getBusinessDate(end, env.BUSINESS_DAY_CUTOFF_HOUR)}T00:00:00.000Z`,
      ),
    };
    const closings = await prisma.dayClosing.findMany({
      where: { businessDate: closingDateRange },
      include: { closedBy: { select: { name: true } } },
      orderBy: { businessDate: "asc" },
    });
    detailRows = closingDetailRows(closings);
  } else {
    detailRows = salesDetailRows(
      bills,
      category === "overall" ? null : category,
    );
  }

  const isSalesCategory = SALES_CATEGORIES.has(category);
  const sheetTitle = isSalesCategory ? "Sales Detail" : CATEGORY_TITLES[category];
  const detailSheetRows = detailRows.length
    ? detailRows
    : [{ Date: "", Note: "No records found for this period." }];
  const csvDetailRows = isSalesCategory
    ? [...detailRows, ...exceptions]
    : detailRows;

  const normalizedFormat = format === "csv" ? "csv" : "xlsx";
  if (normalizedFormat === "csv") {
    const csvWorkbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      csvWorkbook,
      XLSX.utils.json_to_sheet(csvDetailRows.length ? csvDetailRows : detailSheetRows),
      sheetTitle,
    );
    return {
      buffer: XLSX.write(csvWorkbook, { bookType: "csv", type: "buffer" }),
      filename: `cafe147-${category}-${getBusinessDate(new Date(), env.BUSINESS_DAY_CUTOFF_HOUR)}.csv`,
      mimeType: "text/csv; charset=utf-8",
    };
  }

  const workbook = XLSX.utils.book_new();
  if (isSalesCategory) {
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(summaryRows),
      "Summary",
    );
  }
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet(detailSheetRows),
    sheetTitle,
  );
  if (isSalesCategory && exceptions.length) {
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(exceptions),
      "Voids & Reversals",
    );
  }

  return {
    buffer: XLSX.write(workbook, { bookType: "xlsx", type: "buffer" }),
    filename: `cafe147-${category}-${getBusinessDate(new Date(), env.BUSINESS_DAY_CUTOFF_HOUR)}.xlsx`,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };
}
