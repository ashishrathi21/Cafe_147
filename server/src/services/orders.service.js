import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { HttpError } from "../utils/http-error.js";
import { generateReferenceCode, roundMoney, toNumber } from "../utils/money.js";
import { getBusinessDate, getBusinessDayBounds } from "../utils/time.js";
import { emitRealtime } from "../realtime/socket.js";
import { recordAuditLog } from "./audit.service.js";
import { recalculateBillFinancials } from "./bills.service.js";
import { getBusinessSettings } from "./settings.service.js";
import { resolvePublicTable } from "./tables.service.js";
import { ADMIN_ROLES } from "../config/roles.js";

const orderInclude = {
  items: true,
  table: { select: { id: true, tableNumber: true, name: true, code: true } },
  attachedTab: {
    select: {
      id: true,
      billNumber: true,
      tabName: true,
      status: true,
      total: true,
      amountPaid: true,
    },
  },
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
};

async function resolveOrderLines(
  tx,
  requestedItems,
  { publicOnly, counterOnly },
) {
  const ids = [...new Set(requestedItems.map((i) => i.productId))];
  const products = await tx.product.findMany({
    where: {
      id: { in: ids },
      isActive: true,
      ...(counterOnly ? { counterOrderEnabled: true } : {}),
      ...(publicOnly
        ? {
            publicOrderEnabled: true,
            category: { is: { isActive: true, publicOrderEnabled: true } },
          }
        : {}),
    },
    include: { category: { select: { type: true } } },
  });
  const productMap = new Map(products.map((p) => [p.id, p]));

  const lines = [];
  let total = 0;

  for (const item of requestedItems) {
    const product = productMap.get(item.productId);
    if (!product) {
      throw new HttpError(400, "One or more selected products are unavailable");
    }

    // Cigarettes can be sold as a full pack (default) or a single loose stick.
    const isCigarette = product.category?.type === "CIGARETTE";
    const variant = item.variant === "LOOSE" ? "LOOSE" : "PACK";
    let unitPrice = toNumber(product.price);
    let productName = product.name;

    if (isCigarette) {
      if (variant === "LOOSE") {
        if (product.loosePrice === null || product.loosePrice === undefined) {
          throw new HttpError(
            400,
            `${product.name} is not sold as a loose stick`,
          );
        }
        unitPrice = toNumber(product.loosePrice);
        productName = `${product.name} (Loose)`;
      } else {
        productName = `${product.name} (Pack)`;
      }
    }

    const lineTotal = roundMoney(unitPrice * item.quantity);
    total = roundMoney(total + lineTotal);
    lines.push({
      productId: product.id,
      productName,
      quantity: item.quantity,
      unitPrice,
      lineTotal,
    });
  }

  return { lines, total };
}

async function createBillForOrder(tx, order, lines, total, source, userId) {
  const bill = await tx.bill.create({
    data: {
      billNumber: generateReferenceCode("TAB"),
      tabName: order.reference || order.table?.name || "Walk-in Sale",
      tableId: order.tableId || null,
      source,
      orderId: order.id,
      status: total === 0 ? "PAID" : "UNPAID",
      subtotal: total,
      total,
      amountPaid: 0,
      createdById: userId,
      items: {
        create: lines.map((line) => ({
          type: "PRODUCT",
          productId: line.productId,
          description: line.productName,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          lineTotal: line.lineTotal,
        })),
      },
      payers: {
        create: {
          name: order.reference || order.table?.name || "Walk-in Customer",
          allocated: 0,
        },
      },
    },
  });

  const payer = await tx.billPayer.findFirst({
    where: { billId: bill.id },
    select: { id: true },
  });
  if (!payer) throw new HttpError(500, "Could not create the order payer");
  await tx.billItem.updateMany({
    where: { billId: bill.id },
    data: { billPayerId: payer.id },
  });
  await tx.order.update({
    where: { id: order.id },
    data: { attachedBillId: bill.id },
  });

  return recalculateBillFinancials(tx, bill.id);
}

function orderEventPayload(order) {
  const items = order.items || [];
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    tableName: order.table?.name || order.reference || "Counter",
    status: order.status,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    total: items.reduce((sum, item) => sum + toNumber(item.lineTotal), 0),
  };
}

// Every QR order for a table joins a single open tab so the customer receives
// one bill that lists each order separately with a combined grand total.
async function findOrCreateTableTab(tx, table) {
  const cutoffHour = env.BUSINESS_DAY_CUTOFF_HOUR;
  const { start, end } = getBusinessDayBounds(
    getBusinessDate(new Date(), cutoffHour),
    cutoffHour,
  );

  const existing = await tx.bill.findFirst({
    where: {
      tableId: table.id,
      source: "GROUP_TAB",
      closedAt: null,
      status: { in: ["UNPAID", "PARTIALLY_PAID"] },
      createdAt: { gte: start, lte: end },
    },
    orderBy: { createdAt: "asc" },
    include: { payers: { select: { id: true } } },
  });
  if (existing) return existing;

  const owner = await tx.user.findFirst({
    where: { role: { in: ADMIN_ROLES }, isActive: true },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!owner) {
    throw new HttpError(
      500,
      "No active owner or manager account is available to open this table tab",
    );
  }

  return tx.bill.create({
    data: {
      billNumber: generateReferenceCode("TAB"),
      tabName: table.name,
      tableId: table.id,
      source: "GROUP_TAB",
      status: "UNPAID",
      subtotal: 0,
      total: 0,
      amountPaid: 0,
      createdById: owner.id,
      payers: { create: { name: table.name, allocated: 0 } },
    },
    include: { payers: { select: { id: true } } },
  });
}

async function attachOrderToTableTab(tx, order, lines, table) {
  const tab = await findOrCreateTableTab(tx, table);
  const payerId = tab.payers[0]?.id || null;

  await tx.billItem.createMany({
    data: lines.map((line) => ({
      billId: tab.id,
      billPayerId: payerId,
      type: "PRODUCT",
      productId: line.productId,
      description: line.productName,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      lineTotal: line.lineTotal,
    })),
  });

  await tx.order.update({
    where: { id: order.id },
    data: { attachedBillId: tab.id },
  });

  return recalculateBillFinancials(tx, tab.id);
}

export async function createPublicOrder(data) {
  const settings = await getBusinessSettings();
  if (!settings.qrOrderingEnabled) {
    throw new HttpError(
      403,
      "Customer QR ordering is currently paused. Please order at the counter.",
    );
  }

  let table = null;
  if (data.tableCode) {
    table = await resolvePublicTable(data.tableCode);
  }

  const order = await prisma.$transaction(async (tx) => {
    const { lines } = await resolveOrderLines(tx, data.items, {
      publicOnly: true,
      counterOnly: false,
    });
    const created = await tx.order.create({
      data: {
        orderNumber: generateReferenceCode("ORD"),
        tableId: table?.id || null,
        reference: table ? table.name : data.reference || null,
        customerNote: data.customerNote || null,
        status: "PENDING",
        items: { create: lines },
      },
      include: orderInclude,
    });

    // Every QR order for a table joins that table's single open tab so repeat
    // orders roll into one bill while staying listed as separate orders.
    if (table) {
      await attachOrderToTableTab(tx, created, lines, table);
    }

    return tx.order.findUnique({
      where: { id: created.id },
      include: orderInclude,
    });
  });

  emitRealtime("order:new", orderEventPayload(order));
  return order;
}

export async function createCounterOrder(data, userId) {
  return prisma.$transaction(async (tx) => {
    const { lines, total } = await resolveOrderLines(tx, data.items, {
      publicOnly: false,
      counterOnly: true,
    });
    const order = await tx.order.create({
      data: {
        orderNumber: generateReferenceCode("ORD"),
        reference: data.reference || "Counter Sale",
        customerNote: data.customerNote || null,
        status: "COMPLETED",
        items: { create: lines },
      },
      include: { ...orderInclude, items: true },
    });

    const bill = await createBillForOrder(
      tx,
      order,
      lines,
      total,
      "COUNTER_SALE",
      userId,
    );
    return {
      order: await tx.order.findUnique({
        where: { id: order.id },
        include: orderInclude,
      }),
      bill,
    };
  });
}

export async function attachOrderToBill(orderId, billId, userId = null) {
  return prisma.$transaction(async (tx) => {
    const [order, bill] = await Promise.all([
      tx.order.findUnique({
        where: { id: orderId },
        include: { items: true, bill: true },
      }),
      tx.bill.findUnique({ where: { id: billId } }),
    ]);
    if (!order) throw new HttpError(404, "Order not found");
    if (order.status === "CANCELLED")
      throw new HttpError(400, "Cancelled orders cannot be attached to a tab");
    if (order.bill || order.attachedBillId)
      throw new HttpError(409, "This order is already attached to a tab");
    if (!bill) throw new HttpError(404, "Target tab not found");
    if (bill.status === "VOID")
      throw new HttpError(400, "Cannot attach an order to a voided tab");

    await tx.billItem.createMany({
      data: order.items.map((item) => ({
        billId,
        type: "PRODUCT",
        productId: item.productId,
        description: item.productName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
      })),
    });

    await tx.order.update({
      where: { id: orderId },
      data: { status: "COMPLETED", attachedBillId: billId },
    });

    await recordAuditLog(
      {
        actorId: userId,
        action: "ORDER_ATTACHED_TO_TAB",
        entityType: "Order",
        entityId: orderId,
        details: {
          orderNumber: order.orderNumber,
          billId,
          billNumber: bill.billNumber,
        },
      },
      tx,
    );

    const updatedBill = await recalculateBillFinancials(tx, billId);
    const updatedOrder = await tx.order.findUnique({
      where: { id: orderId },
      include: orderInclude,
    });
    return { order: updatedOrder, bill: updatedBill };
  });
}

export async function listOrders({ status } = {}) {
  const where = status ? { status } : {};
  return prisma.order.findMany({
    where,
    include: orderInclude,
    orderBy: { createdAt: "desc" },
    take: 80,
  });
}

export async function updateOrderStatus(orderId, status, userId) {
  const order = await prisma.$transaction(async (tx) => {
    const existing = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true, bill: true, table: true },
    });
    if (!existing) {
      throw new HttpError(404, "Order not found");
    }
    if (existing.status === "CANCELLED") {
      throw new HttpError(400, "Cancelled orders cannot be updated");
    }

    const updated = await tx.order.update({
      where: { id: orderId },
      data: { status },
      include: orderInclude,
    });

    // Only create a standalone bill if the order is NOT already attached to a Group Tab
    if (
      (status === "READY" || status === "COMPLETED") &&
      !existing.bill &&
      !existing.attachedBillId
    ) {
      const total = roundMoney(
        existing.items.reduce((sum, i) => sum + toNumber(i.lineTotal), 0),
      );
      await createBillForOrder(
        tx,
        existing,
        existing.items,
        total,
        "QR_ORDER",
        userId,
      );
      return tx.order.findUnique({
        where: { id: orderId },
        include: orderInclude,
      });
    }

    return updated;
  });

  emitRealtime("order:status", orderEventPayload(order));
  return order;
}

export async function listLiveOrders() {
  const cutoffHour = env.BUSINESS_DAY_CUTOFF_HOUR;
  const { start, end } = getBusinessDayBounds(
    getBusinessDate(new Date(), cutoffHour),
    cutoffHour,
  );

  const orders = await prisma.order.findMany({
    where: {
      status: { in: ["PENDING", "PREPARING", "READY", "COMPLETED"] },
      createdAt: { gte: start, lte: end },
    },
    include: {
      items: { orderBy: { createdAt: "asc" } },
      table: {
        select: { id: true, tableNumber: true, name: true, code: true },
      },
      attachedTab: {
        select: {
          id: true,
          billNumber: true,
          tabName: true,
          status: true,
          total: true,
          amountPaid: true,
          _count: { select: { orders: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
    take: 200,
  });

  return orders.map((order) => ({
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    tableId: order.tableId,
    tableName: order.table?.name || order.reference || "Counter",
    createdAt: order.createdAt,
    customerNote: order.customerNote,
    total: roundMoney(
      order.items.reduce((sum, item) => sum + toNumber(item.lineTotal), 0),
    ),
    items: order.items.map((item) => ({
      id: item.id,
      name: item.productName,
      quantity: toNumber(item.quantity),
      lineTotal: toNumber(item.lineTotal),
    })),
    tab: order.attachedTab
      ? {
          id: order.attachedTab.id,
          billNumber: order.attachedTab.billNumber,
          tabName: order.attachedTab.tabName,
          status: order.attachedTab.status,
          total: toNumber(order.attachedTab.total),
          amountPaid: toNumber(order.attachedTab.amountPaid),
          orderCount: order.attachedTab._count?.orders ?? 0,
        }
      : null,
  }));
}
