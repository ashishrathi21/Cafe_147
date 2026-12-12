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
  packSize: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : v),
    z.coerce.number().int().min(1).nullable().optional(),
  ),
  loosePrice: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : v),
    z.coerce.number().min(0).nullable().optional(),
  ),
  publicOrderEnabled: z.boolean().default(false),
  counterOrderEnabled: z.boolean().default(true),
  isActive: z.boolean().default(true),
})

export const updateProductSchema = createProductSchema.partial().extend({
  isVeg: z.boolean().optional(),
  isSpecial: z.boolean().optional(),
  publicOrderEnabled: z.boolean().optional(),
  counterOrderEnabled: z.boolean().optional(),
  isActive: z.boolean().optional(),
})

const optionalInt = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : v),
  z.coerce.number().int().min(1).nullable().optional(),
)

const optionalDecimal = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : v),
  z.coerce.number().min(0).nullable().optional(),
)

// Cigarettes: pack price (MRP) is the primary price, loose (per stick) price is
// optional. Pack size is the number of sticks in a pack.
export const createCigaretteSchema = z.object({
  name: z.string().trim().min(2).max(100),
  price: z.coerce.number().positive(),
  packSize: optionalInt,
  loosePrice: optionalDecimal,
  costPrice: optionalDecimal,
})

export const updateCigaretteSchema = createCigaretteSchema.partial()
