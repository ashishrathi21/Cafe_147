import { z } from 'zod'

export const createExpenseCategorySchema = z.object({
  name: z.string().trim().min(2).max(60),
})

export const createExpenseSchema = z.object({
  categoryId: z.string().min(1),
  amount: z.coerce.number().positive(),
  description: z.string().trim().min(2).max(200),
  method: z.enum(['CASH', 'UPI']),
  spentAt: z.string().datetime().optional(),
})

export const updateExpenseSchema = createExpenseSchema.partial()

export const createDayClosingSchema = z.object({
  businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  actualCashCounted: z.coerce.number().min(0),
  openingCash: z.coerce.number().min(0).optional().default(0),
  overrideReason: z.string().trim().min(3).max(200).optional(),
})
