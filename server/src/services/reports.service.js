import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { HttpError } from "../utils/http-error.js";
import { roundMoney, toNumber } from "../utils/money.js";
import {
  categorySlugToBucket,
  getItemSalesBucket,
  getSalesBucketLabel,
} from "../utils/category-type.js";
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
  "food-snack",
  "beverage",
  "cigarette",
  "other",
]);

const REPORT_TITLES = {
  overall: "Overall Sales",
  gaming: "Gaming Sales",
  "food-snack": "Food & Snacks Sales",
  beverage: "Beverage Sales",
  cigarette: "Cigarette Sales",
  other: "Other Sales",
  expense: "Expenses",
  payment: "Payment Collections",
  outstanding: "Outstanding",
  closing: "Day Closings",
};

const PAYMENT_METHOD_LABELS = {
  CASH: "Cash",
  UPI: "UPI",
  CREDIT_CARD: "Card",
};

function periodLabel(period) {
  return (
    {
      today: "Today",
      week: "This Week",
      month: "This Month",
      year: "This Year",
      custom: "Custom Range",
    }[period] ||
    period ||
    "Custom Range"
  );
}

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

function methodLabel(method) {
  return PAYMENT_METHOD_LABELS[method] || method;
}

function rowsToAoa(rows) {
  const headers = [];
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!headers.includes(key)) headers.push(key);
    }
  }
  return [
    headers,
    ...rows.map((row) => headers.map((header) => row[header] ?? "")),
  ];
}

function csvCell(value) {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function aoaToCsv(aoa) {
  return aoa.map((row) => row.map(csvCell).join(",")).join("\r\n");
}

function filterSearchText(row) {
  return [
    row["Bill No"],
    row.Table,
    row.Item,
    row.Description,
    row.Payer,
    row.Category,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function salesDetailRows(bills, bucket, { method, search } = {}) {
  const query = search ? search.trim().toLowerCase() : "";
  return bills.flatMap((bill) =>
    bill.items
      .filter((item) => !bucket || getItemSalesBucket(item) === bucket)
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
              : item.product?.category?.name ||
                getSalesBucketLabel(getItemSalesBucket(item)),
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
  ).filter((row) => {
    if (method && !String(row["Payment Method"]).includes(method)) return false;
    if (query && !filterSearchText(row).includes(query)) return false;
    return true;
  });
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
    FOOD_SNACK: 0,
    BEVERAGE: 0,
    CIGARETTE: 0,
    OTHER: 0,
  };
  const salesByPeriod = {};
  let totalSales = 0;

  let rows = bills.flatMap((bill) =>
    bill.items.map((item) => {
      const categoryType = getItemSalesBucket(item);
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

export async function generateReport({
  category,
  period,
  from,
  to,
  method,
  status,
  tableId,
  search,
  expenseCategory,
}) {
  if (!Object.prototype.hasOwnProperty.call(REPORT_TITLES, category))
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
        status: status || { not: "VOID" },
        ...(tableId ? { tableId } : {}),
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
      where: { createdAt: dateRange, ...(method ? { method } : {}) },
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
      where: {
        spentAt: dateRange,
        ...(expenseCategory ? { categoryId: expenseCategory } : {}),
      },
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
  const bucket = categorySlugToBucket(category);
  const exceptions = voidAndReversalRows(voidBills, reversedPayments);
  let detailRows;
  let financeSummaryRows;

  if (category === "expense") {
    detailRows = expenseDetailRows(expenses);
    financeSummaryRows = [
      ["Metric", "Value"],
      [
        "Total Expenses (₹)",
        roundMoney(
          expenses.reduce((sum, expense) => sum + toNumber(expense.amount), 0),
        ),
      ],
      ["Entries", expenses.length],
    ];
  } else if (category === "payment") {
    detailRows = paymentRows(payments);
    const collected = { CASH: 0, UPI: 0, CREDIT_CARD: 0 };
    for (const payment of payments) {
      if (payment.status !== "SUCCEEDED" || payment.bill?.status === "VOID")
        continue;
      collected[payment.method] = roundMoney(
        (collected[payment.method] || 0) + toNumber(payment.amount),
      );
    }
    financeSummaryRows = [
      ["Metric", "Value"],
      ["Cash (₹)", collected.CASH],
      ["UPI (₹)", collected.UPI],
      ["Card (₹)", collected.CREDIT_CARD],
      [
        "Total Collected (₹)",
        roundMoney(collected.CASH + collected.UPI + collected.CREDIT_CARD),
      ],
    ];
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
    financeSummaryRows = [
      ["Metric", "Value"],
      [
        "Total Outstanding (₹)",
        roundMoney(
          outstandingBills.reduce(
            (sum, bill) =>
              sum + Math.max(0, toNumber(bill.total) - toNumber(bill.amountPaid)),
            0,
          ),
        ),
      ],
      ["Open Bills", outstandingBills.length],
    ];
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
    financeSummaryRows = [
      ["Metric", "Value"],
      ["Day Closings", closings.length],
      [
        "Total Sales (₹)",
        roundMoney(
          closings.reduce((sum, closing) => sum + toNumber(closing.totalSales), 0),
        ),
      ],
    ];
  } else {
    detailRows = salesDetailRows(bills, bucket, { method, search });
  }

  // Report header block: title, period and every filter that shaped the export.
  const appliedFilters = [];
  if (method) appliedFilters.push(["Payment Method", methodLabel(method)]);
  if (status) appliedFilters.push(["Bill Status", status]);
  if (tableId) {
    const table = await prisma.table.findUnique({
      where: { id: tableId },
      select: { name: true },
    });
    appliedFilters.push(["Table", table?.name || tableId]);
  }
  if (search) appliedFilters.push(["Search", search]);
  if (expenseCategory) {
    const expenseCat = await prisma.expenseCategory.findUnique({
      where: { id: expenseCategory },
      select: { name: true },
    });
    appliedFilters.push(["Expense Category", expenseCat?.name || expenseCategory]);
  }

  const infoRows = [
    ["Cafe 147 — Business Report"],
    [],
    ["Report", REPORT_TITLES[category]],
    ["Generated On", formatStamp(new Date())],
    ["Period", periodLabel(period)],
    ["From", formatDay(start)],
    ["To", formatDay(end)],
    [],
    ["Applied Filters", ""],
  ];
  if (appliedFilters.length) {
    for (const [label, value] of appliedFilters) infoRows.push([label, value]);
  } else {
    infoRows.push(["None", ""]);
  }

  const isSalesCategory = SALES_CATEGORIES.has(category);
  const detailSheetRows = detailRows.length
    ? detailRows
    : [{ Date: "", Note: "No records found for this period." }];
  const summaryAoa = isSalesCategory ? rowsToAoa(summaryRows) : financeSummaryRows;
  const csvDetailRows = isSalesCategory
    ? [...detailRows, ...exceptions]
    : detailRows;

  const reportAoa = [
    ...infoRows,
    [],
    ["Summary"],
    ...summaryAoa,
    [],
    ["Details"],
    ...rowsToAoa(csvDetailRows.length ? csvDetailRows : detailSheetRows),
  ];

  // CSV only. A BOM is prepended so Excel opens the ₹ amounts correctly.
  return {
    buffer: Buffer.from(`\uFEFF${aoaToCsv(reportAoa)}`, "utf8"),
    filename: `cafe147-${category}-${getBusinessDate(new Date(), env.BUSINESS_DAY_CUTOFF_HOUR)}.csv`,
    mimeType: "text/csv; charset=utf-8",
  };
}
