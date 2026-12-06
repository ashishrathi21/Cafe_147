import 'dotenv/config'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

// Demo-only values; pricing rules stay inactive until an administrator confirms real rates.
const DEMO_PRICING_RULES = [
  { gameType: 'SNOOKER', pricingMode: 'TIME_BASED', ratePerInterval: 4.0, billingIntervalMinutes: 1, minimumCharge: 80.0, fixedPrice: null, isDemo: true, isActive: false },
  { gameType: 'POOL', pricingMode: 'TIME_BASED', ratePerInterval: 3.0, billingIntervalMinutes: 1, minimumCharge: 60.0, fixedPrice: null, isDemo: true, isActive: false },
  { gameType: 'PLAYSTATION', pricingMode: 'TIME_BASED', ratePerInterval: 2.5, billingIntervalMinutes: 1, minimumCharge: 50.0, fixedPrice: null, isDemo: true, isActive: false },
]

const DEFAULT_CATEGORIES = [
  { name: 'Food', type: 'FOOD' },
  { name: 'Beverages', type: 'BEVERAGE' },
  { name: 'Cigarettes', type: 'CIGARETTE' },
  { name: 'Snacks', type: 'FOOD' },
]

const DEFAULT_EXPENSE_CATEGORIES = [
  'Inventory Restock',
  'Electricity & Utilities',
  'Equipment Maintenance',
  'Staff & Misc',
]

const STARTER_PRODUCTS = [
  { category: 'Beverages', name: 'Masala Chai', sku: 'BEV-CHAI', price: 25, stockQuantity: 80, lowStockThreshold: 15, publicOrderEnabled: true },
  { category: 'Beverages', name: 'Cold Coffee', sku: 'BEV-CCOF', price: 90, stockQuantity: 35, lowStockThreshold: 8, publicOrderEnabled: true },
  { category: 'Beverages', name: 'Red Bull 250ml', sku: 'BEV-RDB', price: 125, stockQuantity: 24, lowStockThreshold: 6, publicOrderEnabled: true },
  { category: 'Food', name: 'Classic Veg Sandwich', sku: 'FOOD-VSND', price: 110, stockQuantity: 20, lowStockThreshold: 5, publicOrderEnabled: true },
  { category: 'Food', name: 'Peri Peri Fries', sku: 'FOOD-FRIES', price: 130, stockQuantity: 25, lowStockThreshold: 5, publicOrderEnabled: true },
  { category: 'Snacks', name: 'Nachos & Salsa', sku: 'SNK-NACH', price: 140, stockQuantity: 18, lowStockThreshold: 4, publicOrderEnabled: true },
  { category: 'Cigarettes', name: 'Classic Milds (Single)', sku: 'CIG-CM1', price: 20, stockQuantity: 60, lowStockThreshold: 10, publicOrderEnabled: false },
]

async function main() {
  for (const rule of DEMO_PRICING_RULES) {
    await prisma.gamingPricingRule.upsert({
      where: { gameType: rule.gameType },
      update: {},
      create: rule,
    })
  }

  const categoryMap = {}
  for (const { name, type } of DEFAULT_CATEGORIES) {
    const category = await prisma.category.upsert({
      where: { name },
      update: { type },
      create: { name, type },
    })
    categoryMap[name] = category.id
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

  console.log('Seeded demo-only gaming pricing and Cafe 147 starter categories, expense categories, and products.')
}

main()
  .catch((error) => {
    console.error('Default seed failed:', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
