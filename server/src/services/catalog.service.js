import { prisma } from '../config/database.js'
import { HttpError } from '../utils/http-error.js'

export async function listCategories() {
  return prisma.category.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { products: true } } },
  })
}

export async function createCategory({ name }) {
  return prisma.category.create({ data: { name } })
}

export async function listProducts({ activeOnly = false, publicOnly = false, lowStockOnly = false } = {}) {
  const where = {}
  if (activeOnly) where.isActive = true
  if (publicOnly) {
    where.publicOrderEnabled = true
    where.isActive = true
    where.stockQuantity = { gt: 0 }
  }

  const products = await prisma.product.findMany({
    where,
    include: { category: { select: { id: true, name: true } } },
    orderBy: [{ category: { name: 'asc' } }, { name: 'asc' }],
  })

  if (lowStockOnly) {
    return products.filter((item) => item.isActive && item.stockQuantity <= item.lowStockThreshold)
  }

  return products
}

export async function createProduct(data) {
  const category = await prisma.category.findUnique({ where: { id: data.categoryId } })
  if (!category) {
    throw new HttpError(404, 'Selected category was not found')
  }

  return prisma.product.create({
    data: {
      ...data,
      sku: data.sku || null,
      description: data.description || null,
    },
    include: { category: { select: { id: true, name: true } } },
  })
}

export async function updateProduct(id, data) {
  if (data.categoryId) {
    const category = await prisma.category.findUnique({ where: { id: data.categoryId } })
    if (!category) {
      throw new HttpError(404, 'Selected category was not found')
    }
  }

  const existing = await prisma.product.findUnique({ where: { id } })
  if (!existing) throw new HttpError(404, 'Product not found')

  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.product.update({
    where: { id },
    data: {
      ...data,
      ...(data.sku !== undefined ? { sku: data.sku || null } : {}),
      ...(data.description !== undefined ? { description: data.description || null } : {}),
    },
    include: { category: { select: { id: true, name: true } } },
    })

    if (data.stockQuantity !== undefined && data.stockQuantity !== existing.stockQuantity) {
      const delta = data.stockQuantity - existing.stockQuantity
      await tx.inventoryStockMovement.create({
        data: {
          productId: id,
          type: 'MANUAL_ADJUSTMENT',
          quantity: delta,
          balanceAfter: data.stockQuantity,
          reason: data.stockMovementReason || 'Manual stock adjustment',
        },
      })
    }
    return updated
  })
  return result
}
