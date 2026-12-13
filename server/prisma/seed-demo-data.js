import "dotenv/config";
import { PrismaClient } from "@prisma/client";

// Additive demo-data seeder for local checking only.
//
// It NEVER modifies or deletes existing records. It only ADDS:
//   - 10 cigarette products (upsert by SKU, idempotent)
//   - ~30 days of date-wise gaming sessions, counter sales, payments
//   - date-wise expenses with varied amounts/categories
//
// Re-running is safe: if the demo sales marker is already present it skips the
// sales/expenses pass and only re-ensures the cigarette products.

const prisma = new PrismaClient();

const DAYS = 30;
const IST_OFFSET_MIN = 330;
const DEMO_BILL_PREFIX = "DM-";
const DEMO_EXPENSE_MARK = "[DEMO]";

// Deterministic RNG so the dataset is stable between runs.
let rngState = 20261212;
function rnd() {
  rngState = (rngState * 1103515245 + 12345) % 2147483648;
  return rngState / 2147483648;
}
const randInt = (min, max) => Math.floor(rnd() * (max - min + 1)) + min;
const pick = (arr) => arr[randInt(0, arr.length - 1)];
const chance = (p) => rnd() < p;
const money = (n) => Math.round(n * 100) / 100;

// ---- IST date helpers -------------------------------------------------------

function istParts(date) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return { y: Number(parts.year), m: Number(parts.month), d: Number(parts.day) };
}

// Build an instant for a given IST wall-clock time.
function istAt({ y, m, d }, hour, minute = 0) {
  return new Date(Date.UTC(y, m - 1, d, hour, minute) - IST_OFFSET_MIN * 60_000);
}

function addDays({ y, m, d }, offset) {
  const base = new Date(Date.UTC(y, m - 1, d + offset));
  return { y: base.getUTCFullYear(), m: base.getUTCMonth() + 1, d: base.getUTCDate() };
}

function dateStamp({ y, m, d }) {
  return `${y}${String(m).padStart(2, "0")}${String(d).padStart(2, "0")}`;
}

function isWeekend({ y, m, d }) {
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 || day === 6;
}

// ---- static data ------------------------------------------------------------

const CIGARETTES = [
  { sku: "CIG-01", name: "Gold Flake Kings", packSize: 20, price: 340, loosePrice: 18, costPrice: 300 },
  { sku: "CIG-02", name: "Gold Flake Lights", packSize: 20, price: 340, loosePrice: 18, costPrice: 300 },
  { sku: "CIG-03", name: "Classic Milds", packSize: 20, price: 350, loosePrice: 19, costPrice: 310 },
  { sku: "CIG-04", name: "Classic Regular", packSize: 20, price: 350, loosePrice: 19, costPrice: 310 },
  { sku: "CIG-05", name: "Marlboro Red", packSize: 20, price: 380, loosePrice: 20, costPrice: 330 },
  { sku: "CIG-06", name: "Marlboro Lights", packSize: 20, price: 380, loosePrice: 20, costPrice: 330 },
  { sku: "CIG-07", name: "Benson & Hedges", packSize: 20, price: 400, loosePrice: 21, costPrice: 350 },
  { sku: "CIG-08", name: "Wills Navy Cut", packSize: 20, price: 330, loosePrice: 17, costPrice: 290 },
  { sku: "CIG-09", name: "Silk Cut", packSize: 20, price: 360, loosePrice: 19, costPrice: 315 },
  { sku: "CIG-10", name: "Camel", packSize: 20, price: 390, loosePrice: 20, costPrice: 340 },
];

const PLAYER_NAMES = [
  "Aarav", "Rohan", "Kabir", "Ishaan", "Vivaan", "Aditya", "Arjun", "Rahul",
  "Sneha", "Priya", "Neha", "Karan", "Dev", "Yash", "Ananya", "Meera",
];

// Expenses that recur across the month with varied amounts.
const RECURRING_EXPENSES = [
  { name: "Kitchen Supplies", min: 1200, max: 4200, p: 0.35 },
  { name: "Beverages & Cold Drinks", min: 900, max: 3000, p: 0.3 },
  { name: "Cigarette Stock", min: 2000, max: 6000, p: 0.25 },
  { name: "Cleaning", min: 250, max: 700, p: 0.22 },
  { name: "Miscellaneous", min: 150, max: 900, p: 0.2 },
  { name: "Snooker & Cue Supplies", min: 400, max: 1800, p: 0.12 },
  { name: "PlayStation Games & Accessories", min: 500, max: 2500, p: 0.1 },
  { name: "Maintenance", min: 500, max: 3000, p: 0.1 },
  { name: "Staff Expenses", min: 300, max: 1500, p: 0.12 },
  { name: "Marketing & Promotion", min: 500, max: 2500, p: 0.08 },
];

// Fixed monthly-ish expenses placed on specific day offsets from the range start.
const FIXED_EXPENSES = [
  { offset: 1, name: "Rent", amount: 25000, method: "UPI" },
  { offset: 4, name: "Electricity", amount: 8200, method: "UPI" },
  { offset: 2, name: "Internet & Wi-Fi", amount: 1500, method: "UPI" },
];

const PAYMENT_METHODS = [
  ["CASH", 45],
  ["UPI", 45],
  ["CREDIT_CARD", 10],
];

function weightedMethod(table) {
  const total = table.reduce((sum, [, w]) => sum + w, 0);
  let roll = rnd() * total;
  for (const [value, weight] of table) {
    roll -= weight;
    if (roll <= 0) return value;
  }
  return table[0][0];
}

// ---- helpers ----------------------------------------------------------------

async function ensureCigaretteCategory() {
  const existing = await prisma.category.findFirst({
    where: { OR: [{ type: "CIGARETTE" }, { name: "Cigarettes" }] },
    orderBy: { createdAt: "asc" },
  });
  if (existing) return existing;
  return prisma.category.create({
    data: {
      name: "Cigarettes",
      type: "CIGARETTE",
      displayOrder: 99,
      isActive: true,
      publicOrderEnabled: false,
    },
  });
}

async function ensureExpenseCategories() {
  const names = new Set([
    ...RECURRING_EXPENSES.map((e) => e.name),
    ...FIXED_EXPENSES.map((e) => e.name),
  ]);
  const map = {};
  for (const name of names) {
    const category = await prisma.expenseCategory.upsert({
      where: { name },
      update: {},
      create: { name },
    });
    map[name] = category.id;
  }
  return map;
}

function buildGamingItems(pkg, charge, resourceLabel) {
  const label = pkg ? `${pkg.name} · ${resourceLabel}` : resourceLabel;
  return [
    {
      type: "GAMING",
      description: label,
      quantity: 1,
      unitPrice: charge,
      lineTotal: charge,
    },
  ];
}

function buildProductLine(product) {
  const isCigarette = product.category?.type === "CIGARETTE";
  if (isCigarette) {
    const useLoose = product.loosePrice != null && chance(0.5);
    const unitPrice = Number(useLoose ? product.loosePrice : product.price);
    const quantity = useLoose ? randInt(1, 4) : randInt(1, 2);
    return {
      productId: product.id,
      type: "PRODUCT",
      description: useLoose ? `${product.name} (Loose)` : `${product.name} (Pack)`,
      quantity,
      unitPrice,
      lineTotal: money(unitPrice * quantity),
    };
  }
  const unitPrice = Number(product.price);
  const quantity = randInt(1, 3);
  return {
    productId: product.id,
    type: "PRODUCT",
    description: product.name,
    quantity,
    unitPrice,
    lineTotal: money(unitPrice * quantity),
  };
}

let billSeq = 0;
function nextBillNumber(stamp) {
  billSeq += 1;
  return `${DEMO_BILL_PREFIX}${stamp}-${String(billSeq).padStart(4, "0")}`;
}

async function createBill({
  source,
  createdAt,
  total,
  amountPaid,
  payerName,
  items,
  method,
  userId,
  gamingSessionId = null,
  tableId = null,
  tabName = null,
}) {
  const status = amountPaid <= 0 ? "UNPAID" : amountPaid >= total ? "PAID" : "PARTIALLY_PAID";
  const isSettled = status === "PAID";
  const closedAt = isSettled ? new Date(createdAt.getTime() + 45 * 60_000) : null;
  const stamp = dateStamp(istParts(createdAt));

  const bill = await prisma.bill.create({
    data: {
      billNumber: nextBillNumber(stamp),
      tabName,
      tableId,
      source,
      status,
      subtotal: total,
      total,
      amountPaid,
      closedAt,
      createdById: userId,
      createdAt,
      gamingSessionId,
      items: {
        create: items.map((item, index) => ({
          productId: item.productId || null,
          type: item.type,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: item.lineTotal,
          createdAt: new Date(createdAt.getTime() + index * 60_000),
        })),
      },
      payers: {
        create: [{ name: payerName, allocated: amountPaid }],
      },
      ...(amountPaid > 0
        ? {
            payments: {
              create: [
                {
                  amount: amountPaid,
                  method,
                  status: "SUCCEEDED",
                  idempotencyKey: `dm-${stamp}-${billSeq}`,
                  receivedById: userId,
                  createdAt: new Date(createdAt.getTime() + 5 * 60_000),
                },
              ],
            },
          }
        : {}),
    },
    select: { id: true, billNumber: true },
  });

  return bill;
}

// ---- main -------------------------------------------------------------------

async function main() {
  const existingDemo = await prisma.bill.count({
    where: { billNumber: { startsWith: DEMO_BILL_PREFIX } },
  });

  // Always (idempotently) ensure the cigarette products exist.
  const cigaretteCategory = await ensureCigaretteCategory();
  const cigaretteProducts = [];
  for (const cig of CIGARETTES) {
    const product = await prisma.product.upsert({
      where: { sku: cig.sku },
      update: {
        categoryId: cigaretteCategory.id,
        name: cig.name,
        price: cig.price,
        costPrice: cig.costPrice,
        packSize: cig.packSize,
        loosePrice: cig.loosePrice,
        isVeg: false,
        isActive: true,
        publicOrderEnabled: false,
        counterOrderEnabled: true,
      },
      create: {
        sku: cig.sku,
        categoryId: cigaretteCategory.id,
        name: cig.name,
        price: cig.price,
        costPrice: cig.costPrice,
        packSize: cig.packSize,
        loosePrice: cig.loosePrice,
        isVeg: false,
        isActive: true,
        publicOrderEnabled: false,
        counterOrderEnabled: true,
      },
      include: { category: { select: { id: true, name: true, type: true } } },
    });
    cigaretteProducts.push(product);
  }
  console.log(`Ensured ${cigaretteProducts.length} cigarette products.`);

  if (existingDemo > 0) {
    console.log(
      `Demo sales already present (${existingDemo} bills with "${DEMO_BILL_PREFIX}" prefix). ` +
        "Skipping sales/expense generation to avoid duplicates.",
    );
    return;
  }

  const user =
    (await prisma.user.findFirst({ where: { role: "OWNER" }, orderBy: { createdAt: "asc" } })) ||
    (await prisma.user.findFirst({ orderBy: { createdAt: "asc" } }));
  if (!user) {
    throw new Error("No users found. Run the admin/seed scripts before seeding demo data.");
  }

  const packages = await prisma.gamingPackage.findMany({ where: { isActive: true } });
  const resources = await prisma.gamingResource.findMany({ where: { isActive: true } });
  const menuProducts = await prisma.product.findMany({
    where: { isActive: true, counterOrderEnabled: true, category: { type: { not: "CIGARETTE" } } },
    include: { category: { select: { id: true, name: true, type: true } } },
  });
  const expenseCategories = await ensureExpenseCategories();
  const tables = await prisma.cafeTable.findMany({ where: { isActive: true }, orderBy: { tableNumber: "asc" } });

  if (!packages.length || !menuProducts.length) {
    throw new Error("Expected gaming packages and menu products. Run `npm run db:seed-defaults` first.");
  }

  const today = istParts(new Date());
  let sessionCount = 0;
  let counterCount = 0;
  let expenseCount = 0;

  for (let offset = DAYS - 1; offset >= 0; offset -= 1) {
    const day = addDays(today, -offset);
    const weekend = isWeekend(day);

    // ---- Gaming sessions -------------------------------------------------
    const sessionTarget = weekend ? randInt(4, 7) : randInt(2, 5);
    for (let i = 0; i < sessionTarget; i += 1) {
      const gameType = pick(["SNOOKER", "SNOOKER", "POOL", "POOL", "PLAYSTATION"]);
      const typePackages = packages.filter((p) => p.gameType === gameType);
      const typeResources = resources.filter((r) => r.gameType === gameType);
      const pkg = typePackages.length ? pick(typePackages) : null;
      const resource = typeResources.length ? pick(typeResources) : null;

      const hour = randInt(12, 22);
      const startedAt = istAt(day, hour, randInt(0, 59));
      const allotted = pkg?.durationMinutes || 60;
      const overtimeMin = chance(0.25) ? pick([15, 15, 30]) : 0;
      const endedAt = new Date(startedAt.getTime() + (allotted + overtimeMin) * 60_000);

      const basePrice = Number(pkg?.basePrice || 200);
      const overtimeRate = Number(pkg?.overtimeRatePerInterval || 75);
      const overtimeFee = overtimeMin > 0 ? Math.ceil(overtimeMin / 15) * overtimeRate : 0;
      const charge = money(basePrice + overtimeFee);

      const session = await prisma.gamingSession.create({
        data: {
          gameType,
          resourceId: resource?.id || null,
          resourceLabel: resource?.name || `${gameType} Table`,
          packageId: pkg?.id || null,
          packageNameSnapshot: pkg?.name || null,
          allottedMinutesSnapshot: pkg?.durationMinutes || null,
          maxPlayersSnapshot: pkg?.maxPlayers ?? null,
          controllerCountSnapshot: pkg?.controllerCount ?? null,
          extraPlayerChargeSnapshot: Number(pkg?.extraPlayerCharge || 0),
          overtimeRateSnapshot: pkg?.overtimeRatePerInterval ?? null,
          overtimeIntervalSnapshot: pkg?.overtimeIntervalMinutes || 15,
          startedAt,
          endedAt,
          status: "COMPLETED",
          paymentResponsibility: "GROUP",
          responsibilityLabel: "Group",
          pricingModeSnapshot: "FIXED",
          fixedPriceSnapshot: basePrice,
          calculatedCharge: charge,
          playerGroup: chance(0.4) ? pick(PLAYER_NAMES) + "'s team" : null,
          createdById: user.id,
          createdAt: startedAt,
          players: {
            create: Array.from({ length: randInt(2, 4) }).map(() => ({
              displayName: pick(PLAYER_NAMES),
              isResponsibleForCharge: false,
            })),
          },
        },
        select: { id: true },
      });

      const table = tables.length ? pick(tables) : null;
      const bill = await createBill({
        source: "GAMING_SESSION",
        createdAt: startedAt,
        total: charge,
        amountPaid: charge,
        payerName: session ? pick(PLAYER_NAMES) : "Group",
        items: buildGamingItems(pkg, charge, resource?.name || "Table"),
        method: weightedMethod(PAYMENT_METHODS),
        userId: user.id,
        gamingSessionId: session.id,
        tableId: table?.id || null,
        tabName: table ? `Table ${table.tableNumber}` : "Gaming",
      });
      await prisma.gamingSession.update({ where: { id: session.id }, data: { billId: bill.id } });
      sessionCount += 1;
    }

    // ---- Counter / QR sales ---------------------------------------------
    const counterTarget = weekend ? randInt(7, 12) : randInt(4, 9);
    for (let i = 0; i < counterTarget; i += 1) {
      const lineCount = randInt(1, 4);
      const items = [];
      for (let l = 0; l < lineCount; l += 1) {
        const isCigaretteSale = chance(0.2);
        const pool = isCigaretteSale ? cigaretteProducts : menuProducts;
        items.push(buildProductLine(pick(pool)));
      }
      const total = money(items.reduce((sum, item) => sum + item.lineTotal, 0));
      const partial = chance(0.04);
      const amountPaid = partial ? money(total * pick([0.4, 0.5, 0.6])) : total;
      const createdAt = istAt(day, randInt(12, 22), randInt(0, 59));

      await createBill({
        source: chance(0.75) ? "COUNTER_SALE" : "QR_ORDER",
        createdAt,
        total,
        amountPaid,
        payerName: chance(0.3) ? pick(PLAYER_NAMES) : "Walk-in Guest",
        items,
        method: weightedMethod(PAYMENT_METHODS),
        userId: user.id,
      });
      counterCount += 1;
    }

    // ---- Expenses --------------------------------------------------------
    for (const plan of RECURRING_EXPENSES) {
      if (!chance(plan.p)) continue;
      const amount = money(randInt(plan.min, plan.max));
      await prisma.expense.create({
        data: {
          categoryId: expenseCategories[plan.name],
          amount,
          description: `${DEMO_EXPENSE_MARK} ${plan.name}`,
          method: weightedMethod(PAYMENT_METHODS),
          spentAt: istAt(day, randInt(10, 20), randInt(0, 59)),
          createdById: user.id,
        },
      });
      expenseCount += 1;
    }
  }

  // Fixed monthly-ish expenses on their day offsets within the range.
  for (const fixed of FIXED_EXPENSES) {
    const day = addDays(today, -(DAYS - 1) + fixed.offset);
    await prisma.expense.create({
      data: {
        categoryId: expenseCategories[fixed.name],
        amount: fixed.amount,
        description: `${DEMO_EXPENSE_MARK} ${fixed.name}`,
        method: fixed.method,
        spentAt: istAt(day, randInt(10, 14), 0),
        createdById: user.id,
      },
    });
    expenseCount += 1;
  }

  console.log(
    `Demo data added: ${sessionCount} gaming sessions, ${counterCount} counter/QR sales, ` +
      `${expenseCount} expenses, ${cigaretteProducts.length} cigarettes. Existing data untouched.`,
  );
}

main()
  .catch((error) => {
    console.error("Demo seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
