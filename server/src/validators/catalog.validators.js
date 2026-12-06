import { z } from 'zod'

export const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(50),
  type: z.enum(['FOOD', 'BEVERAGE', 'CIGARETTE', 'OTHER']),
})

export const updateCategorySchema = createCategorySchema

export const createProductSchema = z.object({
  categoryId: z.string().min(1),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional().nullable(),
  sku: z.string().trim().max(40).optional().nullable(),
  price: z.coerce.number().positive(),
  stockQuantity: z.coerce.number().int().min(0).default(0),
  lowStockThreshold: z.coerce.number().int().min(0).default(5),
  publicOrderEnabled: z.boolean().default(false),
  isActive: z.boolean().default(true),
})

export const updateProductSchema = createProductSchema.partial().extend({
  stockMovementReason: z.string().trim().min(3).max(200).optional(),
})
