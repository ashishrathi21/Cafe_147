import { prisma } from "../config/database.js";
import { HttpError } from "../utils/http-error.js";
import { getNextIstMidnight } from "../utils/time.js";
import { recordAuditLog } from "./audit.service.js";

function withCurrentMenuFlags(product, now = new Date()) {
  return {
    ...product,
    isSpecial: Boolean(product.specialUntil && product.specialUntil > now),
  };
}

// Cigarettes are counter-only stock and are deliberately kept out of the menu
// management screen, so they never appear in the regular catalog listings.
const NOT_CIGARETTE = { type: { not: "CIGARETTE" } };

// Single hidden category that owns every cigarette product. It is created on
// demand and is always kept QR-disabled.
export async function ensureCigaretteCategory() {
  const existing = await prisma.category.findFirst({
    where: {
      OR: [{ type: "CIGARETTE" }, { name: "Cigarettes" }],
    },
    orderBy: { createdAt: "asc" },
  });

  if (existing) {
    const alreadyHidden =
      existing.type === "CIGARETTE" &&
      existing.isActive &&
      !existing.publicOrderEnabled;
    if (alreadyHidden) return existing;
    return prisma.category.update({
      where: { id: existing.id },
      data: { type: "CIGARETTE", isActive: true, publicOrderEnabled: false },
    });
  }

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

export async function listCategories({ publicOnly = false } = {}) {
  return prisma.category.findMany({
    where: publicOnly
      ? { isActive: true, publicOrderEnabled: true }
      : { ...NOT_CIGARETTE },
    orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { products: true } } },
  });
}

export async function createCategory(data, actorId) {
  const category = await prisma.category.create({ data });
  await recordAuditLog({
    actorId,
    action: "CATEGORY_CREATED",
    entityType: "Category",
    entityId: category.id,
    details: data,
  });
  return category;
}

export async function updateCategory(id, data, actorId) {
  const existing = await prisma.category.findUnique({ where: { id } });
  if (!existing) throw new HttpError(404, "Category not found");
  const updated = await prisma.category.update({
    where: { id },
    data,
    include: { _count: { select: { products: true } } },
  });
  await recordAuditLog({
    actorId,
    action: "CATEGORY_UPDATED",
    entityType: "Category",
    entityId: id,
    details: data,
  });
  return updated;
}

export async function deleteCategory(id, actorId) {
  const existing = await prisma.category.findUnique({
    where: { id },
    include: { _count: { select: { products: true } } },
  });
  if (!existing) throw new HttpError(404, "Category not found");
  if (existing._count.products > 0) {
    throw new HttpError(
      400,
      "Move or archive products in this category before deleting it",
    );
  }
  await prisma.category.delete({ where: { id } });
  await recordAuditLog({
    actorId,
    action: "CATEGORY_DELETED",
    entityType: "Category",
    entityId: id,
    details: { name: existing.name },
  });
  return { deleted: true };
}

export async function listProducts({
  activeOnly = false,
  publicOnly = false,
  counterOnly = false,
} = {}) {
  const where = {};
  if (activeOnly) where.isActive = true;
  if (counterOnly) {
    where.isActive = true;
    where.counterOrderEnabled = true;
    where.category = { is: { isActive: true, ...NOT_CIGARETTE } };
  }
  if (publicOnly) {
    where.publicOrderEnabled = true;
    where.isActive = true;
    where.category = {
      is: { isActive: true, publicOrderEnabled: true, ...NOT_CIGARETTE },
    };
  }
  // Plain catalog listing (menu management): cigarettes are managed separately.
  if (!counterOnly && !publicOnly) {
    where.category = { is: { ...NOT_CIGARETTE } };
  }

  const products = await prisma.product.findMany({
    where,
    include: {
      category: {
        select: {
          id: true,
          name: true,
          type: true,
          displayOrder: true,
          isActive: true,
          publicOrderEnabled: true,
        },
      },
    },
    orderBy: [
      { category: { displayOrder: "asc" } },
      { category: { name: "asc" } },
      { name: "asc" },
    ],
  });
  const now = new Date();

  return products.map((item) => withCurrentMenuFlags(item, now));
}

export async function createProduct(data, actorId) {
  const category = await prisma.category.findUnique({
    where: { id: data.categoryId },
  });
  if (!category) {
    throw new HttpError(404, "Selected category was not found");
  }

  const { isSpecial, ...productData } = data;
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
    });

    await recordAuditLog(
      {
        actorId,
        action: "PRODUCT_CREATED",
        entityType: "Product",
        entityId: product.id,
        details: { name: product.name, price: product.price },
      },
      tx,
    );

    return withCurrentMenuFlags(product);
  });
}

export async function updateProduct(id, data, actorId) {
  if (data.categoryId) {
    const category = await prisma.category.findUnique({
      where: { id: data.categoryId },
    });
    if (!category) {
      throw new HttpError(404, "Selected category was not found");
    }
  }

  const existing = await prisma.product.findUnique({ where: { id } });
  if (!existing) throw new HttpError(404, "Product not found");

  const { isSpecial, ...productFields } = data;
  return prisma.$transaction(async (tx) => {
    const updated = await tx.product.update({
      where: { id },
      data: {
        ...productFields,
        ...(isSpecial !== undefined
          ? { specialUntil: isSpecial ? getNextIstMidnight() : null }
          : {}),
        ...(productFields.sku !== undefined
          ? { sku: productFields.sku || null }
          : {}),
        ...(productFields.description !== undefined
          ? { description: productFields.description || null }
          : {}),
        ...(productFields.imageUrl !== undefined
          ? { imageUrl: productFields.imageUrl || null }
          : {}),
      },
      include: { category: { select: { id: true, name: true, type: true } } },
    });

    return withCurrentMenuFlags(updated);
  });
}

export async function deleteOrArchiveProduct(id, actorId) {
  const existing = await prisma.product.findUnique({
    where: { id },
    include: { _count: { select: { billItems: true, orderItems: true } } },
  });
  if (!existing) throw new HttpError(404, "Product not found");

  if (existing._count.billItems > 0 || existing._count.orderItems > 0) {
    const archived = await prisma.product.update({
      where: { id },
      data: {
        isActive: false,
        publicOrderEnabled: false,
        counterOrderEnabled: false,
      },
    });
    await recordAuditLog({
      actorId,
      action: "PRODUCT_ARCHIVED",
      entityType: "Product",
      entityId: id,
      details: { name: existing.name },
    });
    return { archived: true, product: archived };
  }

  await prisma.product.delete({ where: { id } });
  await recordAuditLog({
    actorId,
    action: "PRODUCT_DELETED",
    entityType: "Product",
    entityId: id,
    details: { name: existing.name },
  });
  return { deleted: true };
}

// ---- Cigarettes (counter-only stock, kept out of menu management) ----

export async function listCigaretteProducts() {
  const category = await ensureCigaretteCategory();
  const products = await prisma.product.findMany({
    where: { categoryId: category.id, isActive: true },
    orderBy: { name: "asc" },
  });
  const now = new Date();
  return products.map((product) => withCurrentMenuFlags(product, now));
}

export async function createCigaretteProduct(data, actorId) {
  const category = await ensureCigaretteCategory();
  return createProduct(
    {
      ...data,
      categoryId: category.id,
      isVeg: false,
      isSpecial: false,
      publicOrderEnabled: false,
      counterOrderEnabled: true,
    },
    actorId,
  );
}

async function assertCigaretteProduct(id) {
  const existing = await prisma.product.findUnique({
    where: { id },
    include: { category: { select: { type: true } } },
  });
  if (!existing || existing.category?.type !== "CIGARETTE") {
    throw new HttpError(404, "Cigarette product not found");
  }
  return existing;
}

export async function updateCigaretteProduct(id, data, actorId) {
  await assertCigaretteProduct(id);
  return updateProduct(id, data, actorId);
}

export async function deleteCigaretteProduct(id, actorId) {
  await assertCigaretteProduct(id);
  return deleteOrArchiveProduct(id, actorId);
}
