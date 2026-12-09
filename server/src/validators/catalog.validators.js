import { z } from 'zod'

const optionalImageUrl = z.preprocess(
  (v) => (v === '' || v === null ? null : v),
  z.string().trim().url('Image URL must be a valid http/https URL').max(500).nullable().optional(),
)

export const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(50),
  type: z.enum(['FOOD', 'BEVERAGE', 'SNACK', 'CIGARETTE', 'OTHER']),
  displayOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
  publicOrderEnabled: z.boolean().default(true),
})

export const updateCategorySchema = createCategorySchema.partial()

export const createProductSchema = z.object({
  categoryId: z.string().min(1),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional().nullable(),
  isVeg: z.boolean().default(false),
  isSpecial: z.boolean().default(false),
  sku: z.string().trim().max(40).optional().nullable(),
  imageUrl: optionalImageUrl,
  price: z.coerce.number().positive(),
  costPrice: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : v),
    z.coerce.number().min(0).nullable().optional(),
  ),
  stockTracked: z.boolean().default(false),
  stockQuantity: z.coerce.number().int().min(0).default(0),
  lowStockThreshold: z.coerce.number().int().min(0).default(5),
  publicOrderEnabled: z.boolean().default(false),
  counterOrderEnabled: z.boolean().default(true),
  isActive: z.boolean().default(true),
})

export const updateProductSchema = createProductSchema.partial().extend({
  isVeg: z.boolean().optional(),
  isSpecial: z.boolean().optional(),
  stockTracked: z.boolean().optional(),
  stockQuantity: z.coerce.number().int().min(0).optional(),
  lowStockThreshold: z.coerce.number().int().min(0).optional(),
  publicOrderEnabled: z.boolean().optional(),
  counterOrderEnabled: z.boolean().optional(),
  isActive: z.boolean().optional(),
  stockMovementReason: z.string().trim().min(3).max(200).optional(),
})

export const stockAdjustmentSchema = z.object({
  productId: z.string().min(1),
  type: z.enum(['STOCK_ADDITION', 'STOCK_DEDUCTION', 'DAMAGED', 'MANUAL_ADJUSTMENT']),
  quantity: z.coerce.number().int().refine((n) => n !== 0, 'Quantity cannot be zero'),
  reason: z.string().trim().min(3).max(200),
  supplierNote: z.string().trim().max(200).optional().nullable(),
})
