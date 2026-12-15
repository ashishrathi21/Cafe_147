import ExcelJS from "exceljs";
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

const DATE_LABEL_FORMAT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "UTC",
  day: "2-digit",
  month: "short",
  year: "numeric",
});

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

const BILL_SOURCE_LABELS = {
  GAMING_SESSION: "Gaming Session",
  COUNTER_SALE: "Counter Sale",
  QR_ORDER: "QR Order",
  GROUP_TAB: "Group Tab",
};

const SALES_BUCKET_ORDER = [
  "GAMING",
  "FOOD_SNACK",
  "BEVERAGE",
  "CIGARETTE",
  "OTHER",
];

function periodLabel(period) {
  return (
    {
      today: "Today",
      week: "Last 7 Days",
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

function formatCalendarDate(value) {
  if (!value) return "";
  const date =
    value instanceof Date ? value : new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? "" : DATE_LABEL_FORMAT.format(date);
}

function money(value) {
  return toNumber(value).toFixed(2);
}

function statusLabel(status) {
  if (!status) return "";
  return String(status)
    .split("_")
    .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
    .join(" ");
}

function billPaymentLabel(raw) {
  if (!raw) return "";
  return raw
    .split("+")
    .map((part) => (part === "UNPAID" ? "Unpaid" : methodLabel(part)))
    .join(" + ");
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

// Appends a bold-style grand total row aligned to the table's own headers.
function appendTotalsRow(aoa, totals, label = "GRAND TOTAL") {
  const headers = aoa[0] || [];
  if (!headers.length) return aoa;
  const row = headers.map((header, index) => {
    if (index === 0) return label;
    return Object.prototype.hasOwnProperty.call(totals, header)
      ? money(totals[header])
      : "";
  });
  return [...aoa, row];
}

const THIN_BORDER = {
  top: { style: "thin", color: { argb: "FFD1D5DB" } },
  left: { style: "thin", color: { argb: "FFD1D5DB" } },
  bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
  right: { style: "thin", color: { argb: "FFD1D5DB" } },
};

const BRAND_COLOR = "FF065F46";
const INK_COLOR = "FF374151";

function isNumericString(value) {
  return (
    typeof value === "number" ||
    (typeof value === "string" &&
      value.trim() !== "" &&
      /^-?\d+(\.\d+)?$/.test(value.trim()))
  );
}

// Renders the report model as a formatted .xlsx workbook: bold branded
// heading, bordered tables, content-driven column widths and wrapped long text.
async function buildExcelBuffer(model) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Cafe 147";
  workbook.created = new Date();

  const sheetName =
    model.title.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Report";
  const sheet = workbook.addWorksheet(sheetName, {
    pageSetup: {
      orientation: "landscape",
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: 0.4,
        right: 0.4,
        top: 0.5,
        bottom: 0.5,
        header: 0.2,
        footer: 0.2,
      },
    },
  });

  const columnCount = Math.max(
    2,
    model.summary.reduce((max, row) => Math.max(max, row.length), 2),
    model.details ? model.details.headers.length : 0,
    model.exceptions ? model.exceptions.headers.length : 0,
  );
  const widths = new Array(columnCount).fill(0);
  const trackWidth = (values) =>
    values.forEach((value, index) => {
      const length =
        value === null || value === undefined ? 0 : String(value).length;
      if (index < columnCount) widths[index] = Math.max(widths[index], length);
    });

  let rowIndex = 0;
  const addRow = () => {
    rowIndex += 1;
    return sheet.getRow(rowIndex);
  };

  const addSectionHeading = (text) => {
    trackWidth([text]);
    sheet.mergeCells(rowIndex + 1, 1, rowIndex + 1, columnCount);
    const row = addRow();
    row.height = 20;
    const cell = row.getCell(1);
    cell.value = text;
    cell.font = { size: 12, bold: true, color: { argb: BRAND_COLOR } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF0FDF4" },
    };
    cell.alignment = { vertical: "middle" };
  };

  const addTableHeader = (headers) => {
    trackWidth(headers);
    const row = addRow();
    row.height = 24;
    headers.forEach((header, index) => {
      const cell = row.getCell(index + 1);
      cell.value = header;
      cell.font = { size: 10, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF065F46" },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: "center",
        wrapText: true,
      };
      cell.border = THIN_BORDER;
    });
  };

  const addDataRow = (values, headers, { totals = false } = {}) => {
    trackWidth(values);
    const row = addRow();
    headers.forEach((header, index) => {
      const cell = row.getCell(index + 1);
      const raw = values[index];
      const headerText = String(header);
      const isMoney = headerText.includes("₹");
      const isQty = headerText.toLowerCase() === "qty";
      if ((isMoney || isQty) && isNumericString(raw)) {
        cell.value = Number(raw);
        cell.numFmt = isMoney ? "#,##0.00" : "#,##0.##";
        cell.alignment = { vertical: "top", horizontal: "right" };
      } else {
        cell.value = raw ?? "";
        cell.alignment = {
          vertical: "top",
          horizontal: "left",
          wrapText: true,
        };
      }
      cell.font = { size: 10, bold: totals };
      if (totals) {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFDCFCE7" },
        };
        cell.border = {
          top: { style: "medium", color: { argb: BRAND_COLOR } },
          left: { style: "thin", color: { argb: "FFD1D5DB" } },
          bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
          right: { style: "thin", color: { argb: "FFD1D5DB" } },
        };
      } else {
        cell.border = THIN_BORDER;
      }
    });
  };

  // Brand banner and report title.
  trackWidth([model.brand]);
  sheet.mergeCells(rowIndex + 1, 1, rowIndex + 1, columnCount);
  const brandRow = addRow();
  brandRow.height = 30;
  const brandCell = brandRow.getCell(1);
  brandCell.value = model.brand;
  brandCell.font = {
    name: "Calibri",
    size: 20,
    bold: true,
    color: { argb: BRAND_COLOR },
  };
  brandCell.alignment = { vertical: "middle", horizontal: "left" };

  trackWidth([model.title]);
  sheet.mergeCells(rowIndex + 1, 1, rowIndex + 1, columnCount);
  const titleRow = addRow();
  titleRow.height = 22;
  const titleCell = titleRow.getCell(1);
  titleCell.value = model.title;
  titleCell.font = { size: 13, bold: true, color: { argb: INK_COLOR } };
  titleCell.alignment = { vertical: "middle", horizontal: "left" };

  // Metadata block: label bold, value regular.
  for (const [label, value] of model.meta) {
    trackWidth([label, value]);
    const row = addRow();
    const labelCell = row.getCell(1);
    labelCell.value = label;
    labelCell.font = { size: 10, bold: true, color: { argb: INK_COLOR } };
    const valueCell = row.getCell(2);
    valueCell.value = value;
    valueCell.font = { size: 10, color: { argb: INK_COLOR } };
  }

  addRow(); // spacer

  // Applied filters block.
  addSectionHeading("Applied Filters");
  if (model.filters.length) {
    for (const [label, value] of model.filters) {
      trackWidth([label, value]);
      const row = addRow();
      const labelCell = row.getCell(1);
      labelCell.value = label;
      labelCell.font = { size: 10, bold: true, color: { argb: INK_COLOR } };
      const valueCell = row.getCell(2);
      valueCell.value = value;
      valueCell.font = { size: 10, color: { argb: INK_COLOR } };
    }
  } else {
    trackWidth(["None"]);
    const row = addRow();
    const cell = row.getCell(1);
    cell.value = "None";
    cell.font = { size: 10, color: { argb: INK_COLOR } };
  }

  addRow(); // spacer

  // Summary block.
  addSectionHeading("Summary");
  addTableHeader(model.summary[0]);
  for (const [label, value] of model.summary.slice(1)) {
    trackWidth([label, value]);
    const row = addRow();
    const isMoney = String(label).includes("₹");
    const labelCell = row.getCell(1);
    labelCell.value = label;
    labelCell.font = { size: 10 };
    labelCell.alignment = { vertical: "middle", wrapText: true };
    labelCell.border = THIN_BORDER;
    const valueCell = row.getCell(2);
    if (isNumericString(value)) {
      valueCell.value = Number(value);
      valueCell.numFmt = isMoney ? "#,##0.00" : "#,##0";
      valueCell.alignment = { vertical: "middle", horizontal: "right" };
    } else {
      valueCell.value = value ?? "";
      valueCell.alignment = {
        vertical: "middle",
        horizontal: "left",
        wrapText: true,
      };
    }
    valueCell.font = { size: 10 };
    valueCell.border = THIN_BORDER;
  }

  addRow(); // spacer

  // Details block.
  addSectionHeading("Details");
  if (model.details) {
    addTableHeader(model.details.headers);
    for (const row of model.details.rows) {
      addDataRow(row, model.details.headers);
    }
    if (model.details.totals) {
      addDataRow(model.details.totals, model.details.headers, { totals: true });
    }
  } else {
    trackWidth(["No records found for the selected period."]);
    const row = addRow();
    const cell = row.getCell(1);
    cell.value = "No records found for the selected period.";
    cell.font = { size: 10, italic: true, color: { argb: INK_COLOR } };
  }

  // Exceptions block: voided bills and reversed payments.
  if (model.exceptions) {
    addRow(); // spacer
    addSectionHeading("Voided Bills & Reversed Payments");
    addTableHeader(model.exceptions.headers);
    for (const row of model.exceptions.rows) {
      addDataRow(row, model.exceptions.headers);
    }
    if (model.exceptions.totals) {
      addDataRow(model.exceptions.totals, model.exceptions.headers, {
        totals: true,
      });
    }
  }

  // Column widths follow the content, clamped so long text stays readable.
  sheet.columns = widths.map((width) => ({
    width: Math.min(Math.max(width + 2, 10), 42),
  }));

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

// Splits a bill's item value by sales bucket, which lets a single-category
// report attribute that bill's payments and unpaid amount to its own category.
function billBucketSplit(bill) {
  const buckets = new Map();
  let total = 0;

  for (const item of bill.items || []) {
    const amount = toNumber(item.lineTotal);
    if (!(amount > 0)) continue;
    const bucket = getItemSalesBucket(item);
    buckets.set(bucket, (buckets.get(bucket) || 0) + amount);
    total += amount;
  }

  if (total <= 0) return null;
  return { buckets, total };
}

function bucketShareOf(split, bucket) {
  if (!split) return 0;
  return (split.buckets.get(bucket) || 0) / split.total;
}

// Builds the Overall report summary, keeping sales, collections, outstanding
// and expenses as clearly separated blocks. Figures come straight from the
// shared report summary calculation so the numbers stay consistent with the
// ledger.
function salesSummaryAoa(summaryRows) {
  const bucketTotals = new Map();
  const collected = { CASH: 0, UPI: 0, CREDIT_CARD: 0 };
  let expensesTotal = 0;
  let outstandingTotal = 0;
  let totalSales = 0;

  for (const row of summaryRows) {
    const amount = toNumber(row.Amount);
    if (row.Metric === "Sales") {
      bucketTotals.set(
        row["Category Type"],
        roundMoney((bucketTotals.get(row["Category Type"]) || 0) + amount),
      );
      totalSales = roundMoney(totalSales + amount);
    } else if (row.Metric === "Payments") {
      const method = row["Payment Method"];
      collected[method] = roundMoney((collected[method] || 0) + amount);
    } else if (row.Metric === "Expenses") {
      expensesTotal = roundMoney(expensesTotal + amount);
    } else if (row.Metric === "Outstanding") {
      outstandingTotal = roundMoney(outstandingTotal + amount);
    }
  }

  const rows = [["Metric", "Value"]];
  for (const key of SALES_BUCKET_ORDER) {
    const label = getSalesBucketLabel(key);
    rows.push([`Sales - ${label} (₹)`, money(bucketTotals.get(label) || 0)]);
  }
  rows.push(["Total Sales (₹)", money(totalSales)]);
  rows.push(["Collections - Cash (₹)", money(collected.CASH)]);
  rows.push(["Collections - UPI (₹)", money(collected.UPI)]);
  rows.push(["Collections - Card (₹)", money(collected.CREDIT_CARD)]);
  rows.push([
    "Total Collected (₹)",
    money(collected.CASH + collected.UPI + collected.CREDIT_CARD),
  ]);
  rows.push(["Outstanding (₹)", money(outstandingTotal)]);
  rows.push(["Expenses (₹)", money(expensesTotal)]);
  rows.push([
    "Operating Surplus (Sales - Expenses) (₹)",
    money(roundMoney(totalSales - expensesTotal)),
  ]);
  return rows;
}

// Single-category summary: the same columns as the Overall report, but every
// figure is limited to the reported category. Each bill is split by its item
// mix, so payments and unpaid amounts land on the category they were billed
// for. Expenses and operating surplus stay in the Overall report because they
// are business-wide and cannot be attributed to a single sales category.
function categorySummaryAoa({ summaryRows, bills, payments, outstandingBills, bucket }) {
  const collected = { CASH: 0, UPI: 0, CREDIT_CARD: 0 };
  const splits = new Map();
  let totalSales = 0;
  let outstandingTotal = 0;

  for (const row of summaryRows) {
    if (row.Metric !== "Sales") continue;
    if (row["Category Type"] !== getSalesBucketLabel(bucket)) continue;
    totalSales = roundMoney(totalSales + toNumber(row.Amount));
  }

  for (const bill of bills) {
    if (bill.status === "VOID") continue;
    const split = billBucketSplit(bill);
    if (split) splits.set(bill.id, split);
  }

  for (const payment of payments) {
    if (payment.status !== "SUCCEEDED" || payment.bill?.status === "VOID") continue;
    const share = bucketShareOf(splits.get(payment.bill?.id), bucket);
    if (share <= 0) continue;
    collected[payment.method] =
      (collected[payment.method] || 0) + toNumber(payment.amount) * share;
  }

  for (const bill of outstandingBills) {
    if (bill.status === "VOID") continue;
    const share = bucketShareOf(billBucketSplit(bill), bucket);
    if (share <= 0) continue;
    const remaining = Math.max(0, toNumber(bill.total) - toNumber(bill.amountPaid));
    outstandingTotal += remaining * share;
  }

  const cash = roundMoney(collected.CASH);
  const upi = roundMoney(collected.UPI);
  const card = roundMoney(collected.CREDIT_CARD);

  return [
    ["Metric", "Value"],
    [`Sales - ${getSalesBucketLabel(bucket)} (₹)`, money(totalSales)],
    ["Collections - Cash (₹)", money(cash)],
    ["Collections - UPI (₹)", money(upi)],
    ["Collections - Card (₹)", money(card)],
    ["Total Collected (₹)", money(roundMoney(cash + upi + card))],
    ["Outstanding (₹)", money(roundMoney(outstandingTotal))],
  ];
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
  const rows = [];
  for (const bill of bills) {
    const rawMethod = getBillPaymentMethodLabel(bill);
    if (method && !rawMethod.includes(method)) continue;
    for (const item of bill.items) {
      if (bucket && getItemSalesBucket(item) !== bucket) continue;
      const payerNames = item.billPayer
        ? [item.billPayer.name]
        : item.payerShares.map((share) => share.billPayer.name);
      const row = {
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
        "Amount (₹)": money(item.lineTotal),
        "Payment Method": billPaymentLabel(rawMethod),
        Payer:
          payerNames.join(", ") ||
          bill.order?.reference ||
          bill.payers.map((payer) => payer.name).join(", "),
        Staff: bill.createdBy?.name || "",
        Status: statusLabel(bill.status),
      };
      if (query && !filterSearchText(row).includes(query)) continue;
      rows.push(row);
    }
  }
  return rows;
}

function paymentRows(payments) {
  return payments.map((payment) => ({
    Date: formatStamp(payment.createdAt),
    "Bill No": payment.bill.billNumber,
    Payer: payment.billPayer?.name || "Unassigned",
    Method: methodLabel(payment.method),
    "Amount (₹)": money(payment.amount),
    Status: statusLabel(payment.status),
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
      "Amount (₹)": money(bill.total),
      Status: statusLabel(bill.status),
      Reason: "Voided bill",
    })),
    ...reversedPayments.map((payment) => ({
      Date: formatStamp(payment.reversedAt || payment.createdAt),
      Type: "Reversed Payment",
      "Bill No": payment.bill.billNumber,
      Payer: payment.billPayer?.name || "Unassigned",
      Method: methodLabel(payment.method),
      "Amount (₹)": money(payment.amount),
      Status: statusLabel(payment.status),
      Reason: payment.reversalReason || "",
    })),
  ];
}

function expenseDetailRows(expenses) {
  return expenses.map((expense) => ({
    Date: formatStamp(expense.spentAt),
    Category: expense.category.name,
    Description: expense.description || "",
    "Amount (₹)": money(expense.amount),
    Method: methodLabel(expense.method),
    Staff: expense.createdBy.name,
  }));
}

function closingDetailRows(closings) {
  return closings.map((closing) => ({
    Date: formatCalendarDate(closing.businessDate),
    "Total Sales (₹)": money(closing.totalSales),
    "Cash Collected (₹)": money(closing.cashCollected),
    "UPI Collected (₹)": money(closing.upiCollected),
    "Card Collected (₹)": money(closing.cardCollected),
    "Expected Cash (₹)": money(closing.cashExpected),
    "Counted Cash (₹)": money(closing.actualCashCounted),
    "Difference (₹)": money(closing.cashDifference),
    Status: statusLabel(closing.status || "CLOSED"),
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
        bill: { select: { id: true, billNumber: true, status: true } },
        billPayer: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.bill.findMany({
      where: {
        status: { in: ["UNPAID", "PARTIALLY_PAID"] },
        createdAt: dateRange,
      },
      select: {
        total: true,
        amountPaid: true,
        // Item mix is needed to attribute the unpaid amount to a category.
        items: {
          select: {
            type: true,
            lineTotal: true,
            product: { select: { category: { select: { type: true } } } },
          },
        },
      },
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

  // Per-category figures: same attributes as the overall business (sales,
  // Cash/UPI/Card collections, total collected, outstanding), but each payment
  // and unpaid amount is attributed to a category by the bill's item mix.
  const billSplits = new Map();
  for (const bill of bills) {
    if (bill.status === "VOID") continue;
    const split = billBucketSplit(bill);
    if (split) billSplits.set(bill.id, split);
  }
  const categorySummary = {};
  for (const key of SALES_BUCKET_ORDER) {
    categorySummary[key] = {
      sales: roundMoney(categoryTotals[key] || 0),
      cash: 0,
      upi: 0,
      card: 0,
      totalCollected: 0,
      outstanding: 0,
    };
  }
  for (const payment of payments) {
    if (payment.status !== "SUCCEEDED" || payment.bill?.status === "VOID")
      continue;
    const split = billSplits.get(payment.bill?.id);
    const amount = toNumber(payment.amount);
    for (const key of SALES_BUCKET_ORDER) {
      const share = bucketShareOf(split, key);
      if (share <= 0) continue;
      const attr = roundMoney(amount * share);
      if (payment.method === "CASH") categorySummary[key].cash += attr;
      else if (payment.method === "UPI") categorySummary[key].upi += attr;
      else if (payment.method === "CREDIT_CARD")
        categorySummary[key].card += attr;
    }
  }
  for (const bill of outstandingBills) {
    const split = billBucketSplit(bill);
    const remaining = Math.max(
      0,
      toNumber(bill.total) - toNumber(bill.amountPaid),
    );
    if (remaining <= 0) continue;
    for (const key of SALES_BUCKET_ORDER) {
      const share = bucketShareOf(split, key);
      if (share <= 0) continue;
      categorySummary[key].outstanding += remaining * share;
    }
  }
  for (const key of SALES_BUCKET_ORDER) {
    const entry = categorySummary[key];
    entry.cash = roundMoney(entry.cash);
    entry.upi = roundMoney(entry.upi);
    entry.card = roundMoney(entry.card);
    entry.totalCollected = roundMoney(entry.cash + entry.upi + entry.card);
    entry.outstanding = roundMoney(entry.outstanding);
  }

  return {
    period: period || "today",
    from: reportBounds.start,
    to: reportBounds.end,
    totalSales,
    categoryTotals,
    categorySummary,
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
      include: {
        payers: true,
        createdBy: { select: { name: true } },
        // Item mix is needed to attribute the unpaid amount to a category.
        items: {
          select: {
            type: true,
            lineTotal: true,
            product: { select: { category: { select: { type: true } } } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.payment.findMany({
      where: { createdAt: dateRange, ...(method ? { method } : {}) },
      include: {
        bill: { select: { id: true, billNumber: true, status: true } },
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
  const isSalesCategory = SALES_CATEGORIES.has(category);
  const exceptions = voidAndReversalRows(voidBills, reversedPayments);

  let detailRows = [];
  let summaryAoa = [];
  let totals = {};
  let totalsLabel = "GRAND TOTAL";

  if (category === "expense") {
    detailRows = expenseDetailRows(expenses);
    const totalExpenses = roundMoney(
      expenses.reduce((sum, expense) => sum + toNumber(expense.amount), 0),
    );
    const byCategory = new Map();
    for (const expense of expenses) {
      byCategory.set(
        expense.category.name,
        roundMoney(
          (byCategory.get(expense.category.name) || 0) +
            toNumber(expense.amount),
        ),
      );
    }
    summaryAoa = [
      ["Metric", "Value"],
      ["Entries", expenses.length],
      ["Total Expenses (₹)", money(totalExpenses)],
      ...[...byCategory.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, amount]) => [`Category - ${name} (₹)`, money(amount)]),
    ];
    totals = { "Amount (₹)": totalExpenses };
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
    const totalCollected = roundMoney(
      collected.CASH + collected.UPI + collected.CREDIT_CARD,
    );
    summaryAoa = [
      ["Metric", "Value"],
      ["Collections - Cash (₹)", money(collected.CASH)],
      ["Collections - UPI (₹)", money(collected.UPI)],
      ["Collections - Card (₹)", money(collected.CREDIT_CARD)],
      ["Total Collected (₹)", money(totalCollected)],
    ];
    totalsLabel = "TOTAL COLLECTED";
    totals = { "Amount (₹)": totalCollected };
  } else if (category === "outstanding") {
    const billTotal = roundMoney(
      outstandingBills.reduce((sum, bill) => sum + toNumber(bill.total), 0),
    );
    const paidTotal = roundMoney(
      outstandingBills.reduce((sum, bill) => sum + toNumber(bill.amountPaid), 0),
    );
    const outstandingTotal = roundMoney(
      outstandingBills.reduce(
        (sum, bill) =>
          sum + Math.max(0, toNumber(bill.total) - toNumber(bill.amountPaid)),
        0,
      ),
    );
    detailRows = outstandingBills.map((bill) => {
      const total = toNumber(bill.total);
      const paid = toNumber(bill.amountPaid);
      return {
        Date: formatStamp(bill.createdAt),
        "Bill No": bill.billNumber,
        Source: BILL_SOURCE_LABELS[bill.source] || bill.source,
        Payer: bill.payers.map((payer) => payer.name).join(", "),
        "Bill Total (₹)": money(total),
        "Paid (₹)": money(paid),
        "Outstanding (₹)": money(Math.max(0, total - paid)),
        Staff: bill.createdBy.name,
        Status: statusLabel(bill.status),
      };
    });
    summaryAoa = [
      ["Metric", "Value"],
      ["Open Bills", outstandingBills.length],
      ["Bill Total (₹)", money(billTotal)],
      ["Paid (₹)", money(paidTotal)],
      ["Total Outstanding (₹)", money(outstandingTotal)],
    ];
    totals = {
      "Bill Total (₹)": billTotal,
      "Paid (₹)": paidTotal,
      "Outstanding (₹)": outstandingTotal,
    };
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
    const closingTotal = (key) =>
      roundMoney(
        closings.reduce((sum, closing) => sum + toNumber(closing[key]), 0),
      );
    detailRows = closingDetailRows(closings);
    summaryAoa = [
      ["Metric", "Value"],
      ["Day Closings", closings.length],
      ["Total Sales (₹)", money(closingTotal("totalSales"))],
      ["Cash Collected (₹)", money(closingTotal("cashCollected"))],
      ["UPI Collected (₹)", money(closingTotal("upiCollected"))],
      ["Card Collected (₹)", money(closingTotal("cardCollected"))],
      ["Expected Cash (₹)", money(closingTotal("cashExpected"))],
      ["Counted Cash (₹)", money(closingTotal("actualCashCounted"))],
      ["Cash Difference (₹)", money(closingTotal("cashDifference"))],
    ];
    totals = {
      "Total Sales (₹)": closingTotal("totalSales"),
      "Cash Collected (₹)": closingTotal("cashCollected"),
      "UPI Collected (₹)": closingTotal("upiCollected"),
      "Card Collected (₹)": closingTotal("cardCollected"),
      "Expected Cash (₹)": closingTotal("cashExpected"),
      "Counted Cash (₹)": closingTotal("actualCashCounted"),
      "Difference (₹)": closingTotal("cashDifference"),
    };
  } else {
    detailRows = salesDetailRows(bills, bucket, { method, search });
    summaryAoa = bucket
      ? categorySummaryAoa({ summaryRows, bills, payments, outstandingBills, bucket })
      : salesSummaryAoa(summaryRows);
    const detailSales = roundMoney(
      detailRows.reduce((sum, row) => sum + toNumber(row["Amount (₹)"]), 0),
    );
    totals = { "Amount (₹)": detailSales };
  }

  // Report header block: branding, title, period and every filter that shaped
  // the export.
  const appliedFilters = [];
  if (method) appliedFilters.push(["Payment Method", methodLabel(method)]);
  if (status) appliedFilters.push(["Bill Status", statusLabel(status)]);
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

  const rangeStart = formatCalendarDate(
    getBusinessDate(start, env.BUSINESS_DAY_CUTOFF_HOUR),
  );
  const rangeEnd = formatCalendarDate(
    getBusinessDate(end, env.BUSINESS_DAY_CUTOFF_HOUR),
  );

  const detailAoa = detailRows.length ? rowsToAoa(detailRows) : [];
  const detailTotals =
    detailRows.length && Object.keys(totals).length
      ? appendTotalsRow(detailAoa, totals, totalsLabel).at(-1)
      : null;

  // Reversals and voided bills are shown separately so the collection totals
  // above stay clean and uncontaminated.
  let exceptionSection = null;
  if (isSalesCategory && exceptions.length) {
    const exceptionAoa = rowsToAoa(exceptions);
    const exceptionTotal = roundMoney(
      exceptions.reduce((sum, row) => sum + toNumber(row["Amount (₹)"]), 0),
    );
    exceptionSection = {
      headers: exceptionAoa[0],
      rows: exceptionAoa.slice(1),
      totals: appendTotalsRow(
        exceptionAoa,
        { "Amount (₹)": exceptionTotal },
        "TOTAL",
      ).at(-1),
    };
  }

  const model = {
    brand: "Cafe 147",
    title: `${REPORT_TITLES[category]} - Business Report`,
    meta: [
      ["Generated On", formatStamp(new Date())],
      ["Period", periodLabel(period)],
      ["Date Range", `${rangeStart} to ${rangeEnd}`],
    ],
    filters: appliedFilters,
    summary: summaryAoa,
    details: detailRows.length
      ? { headers: detailAoa[0], rows: detailAoa.slice(1), totals: detailTotals }
      : null,
    exceptions: exceptionSection,
  };

  const dayStamp = getBusinessDate(new Date(), env.BUSINESS_DAY_CUTOFF_HOUR);

  return {
    buffer: await buildExcelBuffer(model),
    filename: `cafe147-${category}-${dayStamp}.xlsx`,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };
}
