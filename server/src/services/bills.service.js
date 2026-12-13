import { prisma } from "../config/database.js";
import { HttpError } from "../utils/http-error.js";
import { generateReferenceCode, roundMoney, toNumber } from "../utils/money.js";
import { isAdminRole } from "../config/roles.js";
import { recordAuditLog } from "./audit.service.js";
import {
  calculateEqualPayerShares,
  calculatePayerAllocations,
  distributeTargetSharesAcrossItems,
  findPayerAllocationFloorViolations,
  hasUnassignedBillItems,
} from "./bill-allocation.js";

// The invoice list pages on the server: when the client asks for a page it gets
// one page plus the total count. Pages that need the whole working set at once
// (gaming tabs, live orders) call without paging and get this broad window.
const BILL_LIST_LIMIT = 2000;
const BILL_PAGE_SIZE_DEFAULT = 25;
const BILL_PAGE_SIZE_MAX = 100;

function clampPageSize(value) {
  const size = Number(value);
  if (!Number.isFinite(size) || size <= 0) return BILL_PAGE_SIZE_DEFAULT;
  return Math.min(Math.floor(size), BILL_PAGE_SIZE_MAX);
}

// Resolves the unit price and bill line description for a product, honouring
// the pack/loose (single stick) choice used for cigarettes.
export function resolveProductLine(product, variant) {
  if (variant === "LOOSE") {
    if (product.loosePrice === null || product.loosePrice === undefined) {
      throw new HttpError(400, `${product.name} is not sold as a loose stick`);
    }
    return {
      unitPrice: toNumber(product.loosePrice),
      description: `${product.name} (Loose)`,
    };
  }
  return { unitPrice: toNumber(product.price), description: product.name };
}

const billInclude = {
  table: { select: { id: true, tableNumber: true, name: true, code: true } },
  items: {
    include: {
      payerShares: true,
      billPayer: { select: { id: true, name: true } },
      product: {
        select: {
          id: true,
          name: true,
          categoryId: true,
          category: { select: { name: true, type: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  },
  payers: { orderBy: { createdAt: "asc" } },
  payments: {
    include: {
      receivedBy: { select: { id: true, name: true } },
      reversedBy: { select: { id: true, name: true } },
      billPayer: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  },
  gamingSession: {
    select: {
      id: true,
      gameType: true,
      resourceLabel: true,
      status: true,
      startedAt: true,
      endedAt: true,
      players: { select: { displayName: true } },
    },
  },
  sessions: {
    select: {
      id: true,
      gameType: true,
      resourceLabel: true,
      packageNameSnapshot: true,
      status: true,
      startedAt: true,
      endedAt: true,
      calculatedCharge: true,
      players: { select: { displayName: true } },
    },
    orderBy: { startedAt: "asc" },
  },
  order: { select: { id: true, orderNumber: true, reference: true } },
  orders: {
    select: { id: true, orderNumber: true, reference: true, status: true },
  },
  createdBy: { select: { id: true, name: true } },
};

export async function recalculateBillFinancials(tx, billId) {
  const bill = await tx.bill.findUnique({
    where: { id: billId },
    include: {
      items: { include: { payerShares: true } },
      payments: true,
      payers: true,
    },
  });
  if (!bill) throw new HttpError(404, "Bill not found");

  const allocations = calculatePayerAllocations(bill.items);
  const floorViolations = findPayerAllocationFloorViolations(
    allocations,
    bill.payers,
    bill.payments,
  );
  if (floorViolations.length) {
    const names = bill.payers
      .filter((payer) => floorViolations.includes(payer.id))
      .map((payer) => payer.name);
    throw new HttpError(
      400,
      `Item changes cannot reduce allocations below amounts already paid by ${names.join(", ")}`,
    );
  }

  await Promise.all(
    bill.payers.map((payer) =>
      tx.billPayer.update({
        where: { id: payer.id },
        data: { allocated: allocations.get(payer.id) || 0 },
      }),
    ),
  );

  const subtotal = roundMoney(
    bill.items.reduce((sum, item) => sum + toNumber(item.lineTotal), 0),
  );
  const total = subtotal;
  const amountPaid = roundMoney(
    bill.payments
      .filter((p) => p.status === "SUCCEEDED")
      .reduce((sum, p) => sum + toNumber(p.amount), 0),
  );

  let status = bill.status;
  if (status !== "VOID") {
    if (total === 0 && bill.items.length === 0) status = "UNPAID";
    else if (amountPaid >= total) status = "PAID";
    else if (amountPaid > 0) status = "PARTIALLY_PAID";
    else status = "UNPAID";
  }

  return tx.bill.update({
    where: { id: billId },
    data: { subtotal, total, amountPaid, status },
    include: billInclude,
  });
}

export async function createGroupTab(
  { tabName, tableId, payers = [] },
  userId,
) {
  return prisma.$transaction(async (tx) => {
    const uniqueNames = [
      ...new Set(payers.map((n) => n.trim()).filter(Boolean)),
    ];
    const bill = await tx.bill.create({
      data: {
        billNumber: generateReferenceCode("TAB"),
        tabName,
        tableId: tableId || null,
        source: "GROUP_TAB",
        status: "UNPAID",
        subtotal: 0,
        total: 0,
        amountPaid: 0,
        createdById: userId,
        ...(uniqueNames.length
          ? {
              payers: {
                create: uniqueNames.map((name) => ({ name, allocated: 0 })),
              },
            }
          : {}),
      },
      include: billInclude,
    });

    await recordAuditLog(
      {
        actorId: userId,
        action: "GROUP_TAB_CREATED",
        entityType: "Bill",
        entityId: bill.id,
        details: { billNumber: bill.billNumber, tabName, tableId },
      },
      tx,
    );

    return bill;
  });
}

export async function updateGroupTab(billId, { tabName, tableId }, userId) {
  const bill = await prisma.bill.update({
    where: { id: billId },
    data: {
      ...(tabName !== undefined ? { tabName } : {}),
      ...(tableId !== undefined ? { tableId: tableId || null } : {}),
    },
    include: billInclude,
  });
  await recordAuditLog({
    actorId: userId,
    action: "GROUP_TAB_UPDATED",
    entityType: "Bill",
    entityId: billId,
    details: { tabName, tableId },
  });
  return bill;
}

export async function listBills({ status, source, search, page, pageSize } = {}) {
  const where = {};
  if (status) where.status = status;
  if (source) where.source = source;

  const query = typeof search === "string" ? search.trim() : "";
  if (query) {
    where.OR = [
      { billNumber: { contains: query, mode: "insensitive" } },
      { tabName: { contains: query, mode: "insensitive" } },
      { payers: { some: { name: { contains: query, mode: "insensitive" } } } },
      { table: { is: { name: { contains: query, mode: "insensitive" } } } },
    ];
  }

  // A tab for a game that is still running is not a bill yet — it only appears
  // in the billing list once the session has been stopped.
  where.NOT = {
    OR: [
      { sessions: { some: { status: "ACTIVE" } } },
      { gamingSession: { is: { status: "ACTIVE" } } },
    ],
  };

  const wantsPage = page !== undefined || pageSize !== undefined;
  if (!wantsPage) {
    const bills = await prisma.bill.findMany({
      where,
      include: billInclude,
      orderBy: { createdAt: "desc" },
      take: BILL_LIST_LIMIT,
    });
    return { bills, total: bills.length, page: 1, pageSize: BILL_LIST_LIMIT };
  }

  const size = clampPageSize(pageSize);
  const requestedPage = Number(page);
  const currentPage =
    Number.isFinite(requestedPage) && requestedPage > 0
      ? Math.floor(requestedPage)
      : 1;

  const [bills, total] = await prisma.$transaction([
    prisma.bill.findMany({
      where,
      include: billInclude,
      orderBy: { createdAt: "desc" },
      skip: (currentPage - 1) * size,
      take: size,
    }),
    prisma.bill.count({ where }),
  ]);

  return { bills, total, page: currentPage, pageSize: size };
}

export async function getBillById(billId) {
  const bill = await prisma.bill.findUnique({
    where: { id: billId },
    include: billInclude,
  });
  if (!bill) throw new HttpError(404, "Bill not found");
  return bill;
}

export async function addBillItem(billId, data, userId = null) {
  return prisma.$transaction(async (tx) => {
    const bill = await tx.bill.findUnique({ where: { id: billId } });
    if (!bill) throw new HttpError(404, "Bill not found");
    if (bill.status === "VOID")
      throw new HttpError(400, "Cannot add items to a voided bill");

    if (data.type === "PRODUCT") {
      if (!data.productId) throw new HttpError(400, "Select a product to add");
      const qty = Math.round(data.quantity);
      if (qty < 1)
        throw new HttpError(400, "Product quantity must be at least 1");

      const product = await tx.product.findUnique({
        where: { id: data.productId },
      });
      if (!product || !product.isActive)
        throw new HttpError(404, "Product not available");

      const { unitPrice, description } = resolveProductLine(product, data.variant);
      const lineTotal = roundMoney(unitPrice * qty);
      await tx.billItem.create({
        data: {
          billId,
          billPayerId: data.billPayerId || null,
          type: "PRODUCT",
          productId: product.id,
          description,
          quantity: qty,
          unitPrice,
          lineTotal,
        },
      });
    } else {
      if (!data.description || data.unitPrice === undefined) {
        throw new HttpError(
          400,
          "Adjustment requires a description and unit price",
        );
      }
      const lineTotal = roundMoney(data.quantity * data.unitPrice);
      await tx.billItem.create({
        data: {
          billId,
          billPayerId: data.billPayerId || null,
          type: "ADJUSTMENT",
          description: data.description,
          quantity: data.quantity,
          unitPrice: data.unitPrice,
          lineTotal,
        },
      });
    }

    return recalculateBillFinancials(tx, billId);
  });
}

export async function addBillItems(
  billId,
  items,
  billPayerId = null,
  userId = null,
) {
  return prisma.$transaction(async (tx) => {
    const bill = await tx.bill.findUnique({ where: { id: billId } });
    if (!bill) throw new HttpError(404, "Bill not found");
    if (bill.status === "VOID")
      throw new HttpError(400, "Cannot add items to a voided bill");

    // Pack and loose (single stick) sales of the same product stay on
    // separate lines, so group by product + variant.
    const lineMap = new Map();
    for (const item of items) {
      const variant = item.variant === "LOOSE" ? "LOOSE" : "PACK";
      const key = `${item.productId}::${variant}`;
      const existing = lineMap.get(key);
      if (existing) existing.quantity += item.quantity;
      else
        lineMap.set(key, {
          productId: item.productId,
          variant,
          quantity: item.quantity,
        });
    }
    const lines = [...lineMap.values()];
    const productIds = [...new Set(lines.map((line) => line.productId))];
    const products = await tx.product.findMany({
      where: { id: { in: productIds }, isActive: true },
    });
    const productMap = new Map(
      products.map((product) => [product.id, product]),
    );

    for (const line of lines) {
      const product = productMap.get(line.productId);
      if (!product)
        throw new HttpError(404, "One or more products are not available");
      const { unitPrice, description } = resolveProductLine(
        product,
        line.variant,
      );
      await tx.billItem.create({
        data: {
          billId,
          billPayerId: billPayerId || null,
          type: "PRODUCT",
          productId: line.productId,
          description,
          quantity: line.quantity,
          unitPrice,
          lineTotal: roundMoney(unitPrice * line.quantity),
        },
      });
    }

    return recalculateBillFinancials(tx, billId);
  });
}

export async function setBillPayers(billId, payers) {
  return prisma.$transaction(async (tx) => {
    const bill = await tx.bill.findUnique({
      where: { id: billId },
      include: { payers: true },
    });
    if (!bill) throw new HttpError(404, "Bill not found");
    if (bill.status === "VOID")
      throw new HttpError(400, "Cannot add payers to a voided bill");

    const existingNames = new Set(
      bill.payers.map((payer) => payer.name.toLocaleLowerCase()),
    );
    const newPayers = [];
    for (const payer of payers) {
      const name = payer.name.trim();
      const normalizedName = name.toLocaleLowerCase();
      if (!existingNames.has(normalizedName)) {
        newPayers.push(name);
        existingNames.add(normalizedName);
      }
    }
    if (newPayers.length) {
      await tx.billPayer.createMany({
        data: newPayers.map((name) => ({ billId, name, allocated: 0 })),
      });
    }

    return recalculateBillFinancials(tx, billId);
  });
}

export async function assignBillItemPayers(billId, itemId, data) {
  return prisma.$transaction(async (tx) => {
    const bill = await tx.bill.findUnique({ where: { id: billId } });
    if (!bill) throw new HttpError(404, "Bill not found");
    if (bill.status === "VOID")
      throw new HttpError(400, "Cannot assign items on a voided bill");

    const item = await tx.billItem.findFirst({ where: { id: itemId, billId } });
    if (!item) throw new HttpError(404, "Bill item not found");

    const payerIds =
      data.splitPayerIds || (data.billPayerId ? [data.billPayerId] : []);
    const uniquePayerIds = [...new Set(payerIds)];
    if (uniquePayerIds.length !== payerIds.length) {
      throw new HttpError(400, "Choose each payer only once");
    }

    if (uniquePayerIds.length) {
      const payers = await tx.billPayer.findMany({
        where: { billId, id: { in: uniquePayerIds } },
        select: { id: true },
      });
      if (payers.length !== uniquePayerIds.length) {
        throw new HttpError(
          400,
          "One or more selected payers do not belong to this bill",
        );
      }
    }

    await tx.billItemPayerShare.deleteMany({ where: { billItemId: itemId } });
    await tx.billItem.update({
      where: { id: itemId },
      data: {
        billPayerId: uniquePayerIds.length === 1 ? uniquePayerIds[0] : null,
      },
    });

    if (uniquePayerIds.length > 1) {
      const shares = calculateEqualPayerShares(item.lineTotal, uniquePayerIds);
      await tx.billItemPayerShare.createMany({
        data: shares.map((share) => ({ billItemId: itemId, ...share })),
      });
    }

    return recalculateBillFinancials(tx, billId);
  });
}

async function assertPayersBelongToBill(tx, billId, payerIds) {
  const payers = await tx.billPayer.findMany({
    where: { billId, id: { in: payerIds } },
    select: { id: true },
  });
  if (payers.length !== payerIds.length) {
    throw new HttpError(
      400,
      "One or more selected payers do not belong to this bill",
    );
  }
}

export async function setBillSettlement(billId, data, userId) {
  return prisma.$transaction(async (tx) => {
    const bill = await tx.bill.findUnique({ where: { id: billId } });
    if (!bill) throw new HttpError(404, "Bill not found");
    if (bill.status === "VOID")
      throw new HttpError(400, "Cannot change settlement on a voided bill");

    const items = await tx.billItem.findMany({
      where: { billId },
      orderBy: { createdAt: "asc" },
    });
    if (!items.length)
      throw new HttpError(400, "This bill has no items to settle");

    if (data.mode === "SINGLE") {
      await assertPayersBelongToBill(tx, billId, [data.billPayerId]);
      await tx.billItemPayerShare.deleteMany({
        where: { billItem: { billId } },
      });
      await tx.billItem.updateMany({
        where: { billId },
        data: { billPayerId: data.billPayerId },
      });
    } else if (data.mode === "EQUAL") {
      const payerIds = [...new Set(data.splitPayerIds)];
      if (payerIds.length !== data.splitPayerIds.length)
        throw new HttpError(400, "Choose each payer only once");
      await assertPayersBelongToBill(tx, billId, payerIds);
      await tx.billItemPayerShare.deleteMany({
        where: { billItem: { billId } },
      });
      await tx.billItem.updateMany({
        where: { billId },
        data: { billPayerId: null },
      });
      const shareRows = items.flatMap((item) =>
        calculateEqualPayerShares(item.lineTotal, payerIds).map((share) => ({
          billItemId: item.id,
          ...share,
        })),
      );
      if (shareRows.length)
        await tx.billItemPayerShare.createMany({ data: shareRows });
    } else {
      const payerIds = data.customShares.map((share) => share.billPayerId);
      const uniquePayerIds = [...new Set(payerIds)];
      if (uniquePayerIds.length !== payerIds.length)
        throw new HttpError(400, "Choose each payer only once");
      await assertPayersBelongToBill(tx, billId, uniquePayerIds);

      const itemTotal = roundMoney(
        items.reduce((sum, item) => sum + toNumber(item.lineTotal), 0),
      );
      const targetTotal = roundMoney(
        data.customShares.reduce(
          (sum, share) => sum + toNumber(share.amount),
          0,
        ),
      );
      if (Math.abs(itemTotal - targetTotal) > 0.001) {
        throw new HttpError(
          400,
          `Custom shares (${targetTotal.toFixed(2)}) must add up to the bill total (${itemTotal.toFixed(2)})`,
        );
      }

      const plan = distributeTargetSharesAcrossItems(items, data.customShares);
      await tx.billItemPayerShare.deleteMany({
        where: { billItem: { billId } },
      });
      for (const row of plan) {
        await tx.billItem.update({
          where: { id: row.itemId },
          data: { billPayerId: row.billPayerId },
        });
        if (row.shares.length) {
          await tx.billItemPayerShare.createMany({
            data: row.shares.map((share) => ({
              billItemId: row.itemId,
              billPayerId: share.billPayerId,
              amount: share.amount,
            })),
          });
        }
      }
    }

    const updated = await recalculateBillFinancials(tx, billId);
    await recordAuditLog(
      {
        actorId: userId,
        action: "BILL_SETTLEMENT_SET",
        entityType: "Bill",
        entityId: billId,
        details: { mode: data.mode, billNumber: bill.billNumber },
      },
      tx,
    );
    return updated;
  });
}

export async function recordSplitPayments(billId, data, userId) {
  return prisma.$transaction(async (tx) => {
    const existingKey = await tx.payment.findUnique({
      where: { idempotencyKey: data.idempotencyKey },
    });
    if (existingKey) {
      return tx.bill.findUnique({
        where: { id: existingKey.billId },
        include: billInclude,
      });
    }

    const bill = await tx.bill.findUnique({
      where: { id: billId },
      include: {
        items: { include: { payerShares: true } },
        payers: true,
        payments: true,
      },
    });
    if (!bill) throw new HttpError(404, "Bill not found");
    if (bill.status === "VOID")
      throw new HttpError(400, "Cannot record payment on a voided bill");

    const payments = data.payments.map((payment) => ({
      ...payment,
      amount: roundMoney(payment.amount),
    }));
    const totalAmount = roundMoney(
      payments.reduce((sum, payment) => sum + payment.amount, 0),
    );
    if (totalAmount <= 0) throw new HttpError(400, "Enter an amount to collect");

    const remaining = roundMoney(
      toNumber(bill.total) - toNumber(bill.amountPaid),
    );
    if (remaining <= 0)
      throw new HttpError(400, "This bill is already fully paid");
    if (totalAmount > remaining + 0.001) {
      throw new HttpError(
        400,
        `Payment exceeds remaining balance of ${remaining.toFixed(2)}`,
      );
    }
    if (bill.payers.length && !data.billPayerId)
      throw new HttpError(400, "Select a payer for this payment");
    if (data.billPayerId) {
      const payer = bill.payers.find((entry) => entry.id === data.billPayerId);
      if (!payer)
        throw new HttpError(400, "Selected payer does not belong to this bill");
      const paidByPayer = roundMoney(
        bill.payments
          .filter(
            (payment) =>
              payment.status === "SUCCEEDED" &&
              payment.billPayerId === payer.id,
          )
          .reduce((sum, payment) => sum + toNumber(payment.amount), 0),
      );
      const payerRemaining = roundMoney(toNumber(payer.allocated) - paidByPayer);
      if (totalAmount > payerRemaining + 0.001) {
        throw new HttpError(
          400,
          `${payer.name} has only ${payerRemaining.toFixed(2)} remaining`,
        );
      }
    }
    if (totalAmount >= remaining && hasUnassignedBillItems(bill.items)) {
      throw new HttpError(
        400,
        "Assign all bill items to payers before fully paying this bill",
      );
    }

    let index = 0;
    for (const payment of payments) {
      await tx.payment.create({
        data: {
          billId,
          billPayerId: data.billPayerId || null,
          amount: payment.amount,
          method: payment.method,
          reference: payment.reference || null,
          idempotencyKey:
            index === 0 ? data.idempotencyKey : `${data.idempotencyKey}-${index}`,
          receivedById: userId,
        },
      });
      index += 1;
    }

    return recalculateBillFinancials(tx, billId);
  });
}

export async function recordPayment(billId, data, userId) {
  return prisma.$transaction(async (tx) => {
    const existingKey = await tx.payment.findUnique({
      where: { idempotencyKey: data.idempotencyKey },
    });
    if (existingKey) {
      return tx.bill.findUnique({
        where: { id: existingKey.billId },
        include: billInclude,
      });
    }

    const bill = await tx.bill.findUnique({
      where: { id: billId },
      include: {
        items: { include: { payerShares: true } },
        payers: true,
        payments: true,
      },
    });
    if (!bill) throw new HttpError(404, "Bill not found");
    if (bill.status === "VOID")
      throw new HttpError(400, "Cannot record payment on a voided bill");

    const remaining = roundMoney(
      toNumber(bill.total) - toNumber(bill.amountPaid),
    );
    if (remaining <= 0)
      throw new HttpError(400, "This bill is already fully paid");
    const amount = roundMoney(data.amount);
    if (amount > remaining + 0.001) {
      throw new HttpError(
        400,
        `Payment exceeds remaining balance of ${remaining.toFixed(2)}`,
      );
    }
    if (bill.payers.length && !data.billPayerId) {
      throw new HttpError(400, "Select a payer for this payment");
    }
    if (data.billPayerId) {
      const payer = bill.payers.find((entry) => entry.id === data.billPayerId);
      if (!payer)
        throw new HttpError(400, "Selected payer does not belong to this bill");
      const paidByPayer = roundMoney(
        bill.payments
          .filter(
            (payment) =>
              payment.status === "SUCCEEDED" &&
              payment.billPayerId === payer.id,
          )
          .reduce((sum, payment) => sum + toNumber(payment.amount), 0),
      );
      const payerRemaining = roundMoney(
        toNumber(payer.allocated) - paidByPayer,
      );
      if (amount > payerRemaining + 0.001) {
        throw new HttpError(
          400,
          `${payer.name} has only ${payerRemaining.toFixed(2)} remaining`,
        );
      }
    }
    if (amount >= remaining && hasUnassignedBillItems(bill.items)) {
      throw new HttpError(
        400,
        "Assign all bill items to payers before fully paying this bill",
      );
    }

    await tx.payment.create({
      data: {
        billId,
        billPayerId: data.billPayerId || null,
        amount,
        method: data.method,
        idempotencyKey: data.idempotencyKey,
        reference: data.reference || null,
        receivedById: userId,
      },
    });

    return recalculateBillFinancials(tx, billId);
  });
}

export async function closeTab(billId, { writeOffReason } = {}, user) {
  return prisma.$transaction(async (tx) => {
    const bill = await tx.bill.findUnique({
      where: { id: billId },
      include: {
        items: { include: { payerShares: true } },
        sessions: true,
        gamingSession: true,
        payers: true,
      },
    });
    if (!bill) throw new HttpError(404, "Tab not found");
    if (bill.status === "VOID")
      throw new HttpError(400, "Cannot close a voided tab");

    const activeSessions = [
      ...(bill.gamingSession ? [bill.gamingSession] : []),
      ...(bill.sessions || []),
    ].filter((s) => s.status === "ACTIVE");

    if (activeSessions.length > 0) {
      throw new HttpError(
        400,
        `End active gaming session(s) (${activeSessions.map((s) => s.resourceLabel).join(", ")}) before closing this tab`,
      );
    }
    if (hasUnassignedBillItems(bill.items)) {
      throw new HttpError(
        400,
        "Assign every item to a payer before closing this tab",
      );
    }

    const remaining = roundMoney(
      toNumber(bill.total) - toNumber(bill.amountPaid),
    );
    if (remaining > 0.01) {
      if (!writeOffReason) {
        throw new HttpError(
          400,
          `Tab still has an outstanding balance of ₹${remaining.toFixed(2)}. Collect payment or record an authorized write-off.`,
        );
      }
      if (!isAdminRole(user.role)) {
        throw new HttpError(
          403,
          "Only an owner or manager can authorize a balance write-off to close a tab",
        );
      }
      await tx.billItem.create({
        data: {
          billId,
          billPayerId: bill.payers[0]?.id || null,
          type: "ADJUSTMENT",
          description: `Authorized write-off: ${writeOffReason}`,
          quantity: 1,
          unitPrice: -remaining,
          lineTotal: -remaining,
        },
      });
      await tx.bill.update({
        where: { id: billId },
        data: { writeOffAmount: remaining, writeOffReason },
      });
    }

    await tx.bill.update({
      where: { id: billId },
      data: { closedAt: new Date(), closedById: user.id },
    });

    await recordAuditLog(
      {
        actorId: user.id,
        action: "GROUP_TAB_CLOSED",
        entityType: "Bill",
        entityId: billId,
        details: {
          billNumber: bill.billNumber,
          writeOffAmount: remaining > 0.01 ? remaining : 0,
          writeOffReason: writeOffReason || null,
        },
      },
      tx,
    );

    return recalculateBillFinancials(tx, billId);
  });
}

export async function reversePayment(paymentId, reversalReason, userId) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { id: paymentId } });
    if (!payment) throw new HttpError(404, "Payment record not found");
    if (payment.status === "REVERSED")
      throw new HttpError(400, "Payment is already reversed");

    await tx.payment.update({
      where: { id: paymentId },
      data: {
        status: "REVERSED",
        reversedById: userId,
        reversedAt: new Date(),
        reversalReason,
      },
    });

    await recordAuditLog(
      {
        actorId: userId,
        action: "PAYMENT_REVERSED",
        entityType: "Payment",
        entityId: paymentId,
        details: {
          billId: payment.billId,
          amount: payment.amount,
          method: payment.method,
          reversalReason,
        },
      },
      tx,
    );

    return recalculateBillFinancials(tx, payment.billId);
  });
}

export async function voidBill(billId, actorId = null) {
  const bill = await prisma.bill.findUnique({
    where: { id: billId },
    include: { payments: true },
  });
  if (!bill) throw new HttpError(404, "Bill not found");
  if (bill.payments.some((p) => p.status === "SUCCEEDED")) {
    throw new HttpError(
      400,
      "Reverse all succeeded payments before voiding this bill",
    );
  }

  const updated = await prisma.bill.update({
    where: { id: billId },
    data: { status: "VOID" },
    include: billInclude,
  });

  await recordAuditLog({
    actorId,
    action: "BILL_VOIDED",
    entityType: "Bill",
    entityId: billId,
    details: { billNumber: bill.billNumber },
  });

  return updated;
}
