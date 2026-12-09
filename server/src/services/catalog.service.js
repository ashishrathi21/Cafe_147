import { prisma } from '../config/database.js'
import { HttpError } from '../utils/http-error.js'
import { getNextIstMidnight } from '../utils/time.js'
import { recordAuditLog } from './audit.service.js'

function withCurrentMenuFlags(product, now = new Date()) {
  return {
    ...product,
    isSpecial: Boolean(product.specialUntil && product.specialUntil > now),
  }
}

export async function listCategories({ publicOnly = false } = {}) {
  return prisma.category.findMany({
    where: publicOnly ? { isActive: true, publicOrderEnabled: true } : {},
    orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
    include: { _count: { select: { products: true } } },
  })
}

export async function createCategory(data, actorId) {
  const category = await prisma.category.create({ data })
  await recordAuditLog({
    actorId,
    action: 'CATEGORY_CREATED',
    entityType: 'Category',
    entityId: category.id,
    details: data,
  })
  return category
}

export async function updateCategory(id, data, actorId) {
  const existing = await prisma.category.findUnique({ where: { id } })
  if (!existing) throw new HttpError(404, 'Category not found')
  const updated = await prisma.category.update({
    where: { id },
    data,
    include: { _count: { select: { products: true } } },
  })
  await recordAuditLog({
    actorId,
    action: 'CATEGORY_UPDATED',
    entityType: 'Category',
    entityId: id,
    details: data,
  })
  return updated
}

export async function deleteCategory(id, actorId) {
  const existing = await prisma.category.findUnique({
    where: { id },
    include: { _count: { select: { products: true } } },
  })
  if (!existing) throw new HttpError(404, 'Category not found')
  if (existing._count.products > 0) {
    throw new HttpError(400, 'Move or archive products in this category before deleting it')
  }
  await prisma.category.delete({ where: { id } })
  await recordAuditLog({
    actorId,
    action: 'CATEGORY_DELETED',
    entityType: 'Category',
    entityId: id,
    details: { name: existing.name },
  })
  return { deleted: true }
}

export async function listProducts({ activeOnly = false, publicOnly = false, counterOnly = false, lowStockOnly = false } = {}) {
  const where = {}
  if (activeOnly) where.isActive = true
  if (counterOnly) {
    where.isActive = true
    where.counterOrderEnabled = true
    where.category = { is: { isActive: true } }
  }
  if (publicOnly) {
    where.publicOrderEnabled = true
    where.isActive = true
    where.category = { is: { isActive: true, publicOrderEnabled: true } }
    where.OR = [{ stockTracked: false }, { stockQuantity: { gt: 0 } }]
  }

  const products = await prisma.product.findMany({
    where,
    include: {
      category: {
        select: { id: true, name: true, type: true, displayOrder: true, isActive: true, publicOrderEnabled: true },
      },
    },
    orderBy: [{ category: { displayOrder: 'asc' } }, { category: { name: 'asc' } }, { name: 'asc' }],
  })
  const now = new Date()

  if (lowStockOnly) {
    return products
      .filter((item) => item.isActive && item.stockTracked && item.stockQuantity <= item.lowStockThreshold)
      .map((item) => withCurrentMenuFlags(item, now))
  }

  return products.map((item) => withCurrentMenuFlags(item, now))
}

export async function createProduct(data, actorId) {
  const category = await prisma.category.findUnique({ where: { id: data.categoryId } })
  if (!category) {
    throw new HttpError(404, 'Selected category was not found')
  }

  const { isSpecial, ...productData } = data
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.create({
      data: {
        ...productData,
        specialUntil: isSpecial ? getNextIstMidnight() : null,
        sku: productData.sku || null,
        description: productData.description || null,
        imageUrl: productData.imageUrl || null,
      },
      include: { category: { select: { id: true, name: true, type: true } } },
    })

    if (product.stockQuantity > 0) {
      await tx.inventoryStockMovement.create({
        data: {
          productId: product.id,
          type: 'STOCK_ADDITION',
          quantity: product.stockQuantity,
          balanceAfter: product.stockQuantity,
          reason: 'Initial opening stock',
          createdById: actorId,
        },
      })
    }

    await recordAuditLog({
      actorId,
      action: 'PRODUCT_CREATED',
      entityType: 'Product',
      entityId: product.id,
      details: { name: product.name, price: product.price },
    }, tx)

    return withCurrentMenuFlags(product)
  })
}

export async function updateProduct(id, data, actorId) {
  if (data.categoryId) {
    const category = await prisma.category.findUnique({ where: { id: data.categoryId } })
    if (!category) {
      throw new HttpError(404, 'Selected category was not found')
    }
  }

  const existing = await prisma.product.findUnique({ where: { id } })
  if (!existing) throw new HttpError(404, 'Product not found')

  const { stockMovementReason, isSpecial, ...productFields } = data
  return prisma.$transaction(async (tx) => {
    const updated = await tx.product.update({
      where: { id },
      data: {
        ...productFields,
        ...(isSpecial !== undefined
          ? { specialUntil: isSpecial ? getNextIstMidnight() : null }
          : {}),
        ...(productFields.sku !== undefined ? { sku: productFields.sku || null } : {}),
        ...(productFields.description !== undefined ? { description: productFields.description || null } : {}),
        ...(productFields.imageUrl !== undefined ? { imageUrl: productFields.imageUrl || null } : {}),
      },
      include: { category: { select: { id: true, name: true, type: true } } },
    })

    if (productFields.stockQuantity !== undefined && productFields.stockQuantity !== existing.stockQuantity) {
      const delta = productFields.stockQuantity - existing.stockQuantity
      await tx.inventoryStockMovement.create({
        data: {
          productId: id,
          type: 'MANUAL_ADJUSTMENT',
          quantity: delta,
          balanceAfter: productFields.stockQuantity,
          reason: stockMovementReason || 'Manual stock adjustment',
          createdById: actorId,
        },
      })
    }

    return withCurrentMenuFlags(updated)
  })
}

export async function deleteOrArchiveProduct(id, actorId) {
  const existing = await prisma.product.findUnique({
    where: { id },
    include: { _count: { select: { billItems: true, orderItems: true } } },
  })
  if (!existing) throw new HttpError(404, 'Product not found')

  if (existing._count.billItems > 0 || existing._count.orderItems > 0) {
    const archived = await prisma.product.update({
      where: { id },
      data: { isActive: false, publicOrderEnabled: false, counterOrderEnabled: false },
    })
    await recordAuditLog({
      actorId,
      action: 'PRODUCT_ARCHIVED',
      entityType: 'Product',
      entityId: id,
      details: { name: existing.name },
    })
    return { archived: true, product: archived }
  }

  await prisma.inventoryStockMovement.deleteMany({ where: { productId: id } })
  await prisma.product.delete({ where: { id } })
  await recordAuditLog({
    actorId,
    action: 'PRODUCT_DELETED',
    entityType: 'Product',
    entityId: id,
    details: { name: existing.name },
  })
  return { deleted: true }
}

export async function adjustInventoryStock({ productId, type, quantity, reason, supplierNote }, actorId) {
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({ where: { id: productId } })
    if (!product) throw new HttpError(404, 'Product not found')

    const delta = type === 'STOCK_ADDITION'
      ? Math.abs(quantity)
      : (type === 'STOCK_DEDUCTION' || type === 'DAMAGED')
        ? -Math.abs(quantity)
        : quantity

    const nextStock = product.stockQuantity + delta
    if (nextStock < 0) {
      throw new HttpError(400, `Stock for ${product.name} cannot become negative (current: ${product.stockQuantity})`)
    }

    const updated = await tx.product.update({
      where: { id: productId },
      data: { stockQuantity: nextStock },
      include: { category: { select: { id: true, name: true, type: true } } },
    })

    const movement = await tx.inventoryStockMovement.create({
      data: {
        productId,
        type,
        quantity: delta,
        balanceAfter: nextStock,
        reason,
        supplierNote: supplierNote || null,
        createdById: actorId,
      },
    })

    await recordAuditLog({
      actorId,
      action: `INVENTORY_${type}`,
      entityType: 'Product',
      entityId: productId,
      details: { productName: product.name, delta, balanceAfter: nextStock, reason, supplierNote },
    }, tx)

    return { product: withCurrentMenuFlags(updated), movement }
  })
}

export async function listInventoryMovements({ productId, type, limit = 120 } = {}) {
  const where = {}
  if (productId) where.productId = productId
  if (type) where.type = type

  return prisma.inventoryStockMovement.findMany({
    where,
    include: {
      product: { select: { id: true, name: true, sku: true, category: { select: { name: true } } } },
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  })
}
