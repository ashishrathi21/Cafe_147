import 'dotenv/config'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const DEFAULT_RESOURCES = [
  { name: 'Snooker 1', gameType: 'SNOOKER', displayOrder: 1 },
  { name: 'Snooker 2', gameType: 'SNOOKER', displayOrder: 2 },
  { name: 'Snooker 3', gameType: 'SNOOKER', displayOrder: 3 },
  { name: 'Pool 1', gameType: 'POOL', displayOrder: 4 },
  { name: 'Pool 2', gameType: 'POOL', displayOrder: 5 },
  { name: 'Pool 3', gameType: 'POOL', displayOrder: 6 },
  { name: 'PS5 Station 1', gameType: 'PLAYSTATION', displayOrder: 7 },
  { name: 'PS5 Station 2', gameType: 'PLAYSTATION', displayOrder: 8 },
]

const DEFAULT_PACKAGES = [
  { code: 'SNOOKER_60', gameType: 'SNOOKER', name: 'Snooker 60 min', durationMinutes: 60, maxPlayers: 4, basePrice: 300, displayOrder: 1 },
  { code: 'SNOOKER_30', gameType: 'SNOOKER', name: 'Snooker 30 min', durationMinutes: 30, maxPlayers: 4, basePrice: 150, displayOrder: 2 },
  { code: 'SNOOKER_SINGLES_20', gameType: 'SNOOKER', name: 'Singles (20 min)', durationMinutes: 20, maxPlayers: 2, basePrice: 100, displayOrder: 3 },
  { code: 'SNOOKER_TRACE_30', gameType: 'SNOOKER', name: 'Trace (30 min)', durationMinutes: 30, maxPlayers: 3, basePrice: 150, displayOrder: 4 },
  { code: 'SNOOKER_DOUBLES_30', gameType: 'SNOOKER', name: 'Doubles (30 min)', durationMinutes: 30, maxPlayers: 4, basePrice: 150, displayOrder: 5 },
  { code: 'SNOOKER_RD_60', gameType: 'SNOOKER', name: 'RD (60 min)', durationMinutes: 60, maxPlayers: 4, basePrice: 300, extraPlayerCharge: 50, extraPlayerApplies: true, displayOrder: 6 },
  { code: 'SNOOKER_RD_30', gameType: 'SNOOKER', name: 'RD (30 min)', durationMinutes: 30, maxPlayers: 4, basePrice: 150, extraPlayerCharge: 50, extraPlayerApplies: true, displayOrder: 7 },
  { code: 'SNOOKER_SHUFFLE', gameType: 'SNOOKER', name: 'Shuffle (Per Frame / 15 min)', durationMinutes: 15, maxPlayers: null, basePrice: 100, isFrameBased: true, displayOrder: 8 },
  { code: 'POOL_60', gameType: 'POOL', name: 'Pool 60 min', durationMinutes: 60, maxPlayers: null, basePrice: 250, displayOrder: 9 },
  { code: 'POOL_30', gameType: 'POOL', name: 'Pool 30 min', durationMinutes: 30, maxPlayers: null, basePrice: 150, displayOrder: 10 },
  { code: 'PS_SINGLE_30', gameType: 'PLAYSTATION', name: 'Single Controller · 30 min', durationMinutes: 30, controllerCount: 1, basePrice: 100, displayOrder: 11 },
  { code: 'PS_SINGLE_60', gameType: 'PLAYSTATION', name: 'Single Controller · 60 min', durationMinutes: 60, controllerCount: 1, basePrice: 150, displayOrder: 12 },
  { code: 'PS_DOUBLE_30', gameType: 'PLAYSTATION', name: 'Double Controller · 30 min', durationMinutes: 30, controllerCount: 2, basePrice: 150, displayOrder: 13 },
  { code: 'PS_DOUBLE_60', gameType: 'PLAYSTATION', name: 'Double Controller · 60 min', durationMinutes: 60, controllerCount: 2, basePrice: 200, displayOrder: 14 },
]

const DEFAULT_CATEGORIES = [
  { name: 'Food', type: 'FOOD', displayOrder: 1, publicOrderEnabled: true },
  { name: 'Beverages', type: 'BEVERAGE', displayOrder: 2, publicOrderEnabled: true },
  { name: 'Snacks', type: 'SNACK', displayOrder: 3, publicOrderEnabled: true },
  { name: 'Cigarettes', type: 'CIGARETTE', displayOrder: 4, publicOrderEnabled: false },
]

const DEFAULT_EXPENSE_CATEGORIES = [
  'Kitchen Supplies',
  'Cigarette Stock',
  'Maintenance',
  'Electricity',
  'Cleaning',
  'Staff Expenses',
  'Miscellaneous',
]

const STARTER_PRODUCTS = [
  { category: 'Beverages', name: 'Masala Chai', sku: 'BEV-CHAI', price: 25, stockQuantity: 80, lowStockThreshold: 15, publicOrderEnabled: true },
  { category: 'Beverages', name: 'Cold Coffee', sku: 'BEV-CCOF', price: 110, stockQuantity: 35, lowStockThreshold: 8, publicOrderEnabled: true },
  { category: 'Beverages', name: 'Red Bull 250ml', sku: 'BEV-RDB', price: 125, stockQuantity: 24, lowStockThreshold: 6, publicOrderEnabled: true },
  { category: 'Food', name: 'Classic Veg Sandwich', sku: 'FOOD-VSND', price: 110, stockQuantity: 20, lowStockThreshold: 5, publicOrderEnabled: true },
  { category: 'Food', name: 'Peri Peri Fries', sku: 'FOOD-FRIES', price: 130, stockQuantity: 25, lowStockThreshold: 5, publicOrderEnabled: true },
  { category: 'Snacks', name: 'Nachos & Salsa', sku: 'SNK-NACH', price: 140, stockQuantity: 18, lowStockThreshold: 4, publicOrderEnabled: true },
  { category: 'Cigarettes', name: 'Classic Milds (Single)', sku: 'CIG-CM1', price: 20, stockQuantity: 60, lowStockThreshold: 10, publicOrderEnabled: false },
]

export async function seedDefaults() {
  await prisma.businessSettings.upsert({
    where: { id: 'default' },
    update: {},
    create: { id: 'default', businessName: 'Cafe 147', defaultOpeningCash: 0 },
  })

  for (const resource of DEFAULT_RESOURCES) {
    await prisma.gamingResource.upsert({
      where: { name: resource.name },
      update: {},
      create: resource,
    })
  }

  for (const pkg of DEFAULT_PACKAGES) {
    await prisma.gamingPackage.upsert({
      where: { code: pkg.code },
      update: {},
      create: pkg,
    })
  }

  for (let tableNumber = 1; tableNumber <= 15; tableNumber += 1) {
    const code = `TBL-${String(tableNumber).padStart(2, '0')}`
    await prisma.cafeTable.upsert({
      where: { tableNumber },
      update: {},
      create: {
        tableNumber,
        name: `Table ${tableNumber}`,
        code,
        area: tableNumber <= 6 ? 'Gaming Floor' : 'Cafe Lounge',
        qrEnabled: true,
        isActive: true,
      },
    })
  }

  const categoryMap = {}
  for (const cat of DEFAULT_CATEGORIES) {
    const category = await prisma.category.upsert({
      where: { name: cat.name },
      update: { type: cat.type },
      create: cat,
    })
    categoryMap[cat.name] = category.id
  }

  for (const name of DEFAULT_EXPENSE_CATEGORIES) {
    await prisma.expenseCategory.upsert({
      where: { name },
      update: {},
      create: { name },
    })
  }

  const productCount = await prisma.product.count()
  if (productCount === 0) {
    for (const item of STARTER_PRODUCTS) {
      await prisma.product.create({
        data: {
          categoryId: categoryMap[item.category],
          name: item.name,
          sku: item.sku,
          price: item.price,
          stockQuantity: item.stockQuantity,
          lowStockThreshold: item.lowStockThreshold,
          publicOrderEnabled: item.publicOrderEnabled,
        },
      })
    }
  }
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  seedDefaults()
    .then(() => {
      console.log('Seeded Cafe 147 packages, 15 tables, resources, categories, expense categories, and products.')
    })
    .catch((error) => {
      console.error('Default seed failed:', error)
      process.exitCode = 1
    })
    .finally(async () => {
      await prisma.$disconnect()
    })
}
