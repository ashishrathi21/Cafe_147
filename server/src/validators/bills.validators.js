import { z } from 'zod'

export const addBillItemSchema = z.object({
  type: z.enum(['PRODUCT', 'ADJUSTMENT']).default('PRODUCT'),
  productId: z.string().min(1).optional(),
  description: z.string().trim().min(1).max(120).optional(),
  quantity: z.coerce.number().positive(),
  unitPrice: z.coerce.number().optional(),
})

export const addBillItemsSchema = z.object({
  items: z.array(z.object({
    productId: z.string().min(1),
    quantity: z.coerce.number().int().min(1).max(100),
  })).min(1).max(100),
})

export const setBillPayersSchema = z.object({
  payers: z.array(z.object({
    name: z.string().trim().min(1).max(60),
  })).min(1),
})

export const assignBillItemPayersSchema = z.union([
  z.object({ billPayerId: z.string().min(1).nullable() }).strict(),
  z.object({ splitPayerIds: z.array(z.string().min(1)).min(2) }).strict(),
])

export const recordPaymentSchema = z.object({
  amount: z.coerce.number().positive(),
  method: z.enum(['CASH', 'UPI']),
  billPayerId: z.string().min(1).optional().nullable(),
  reference: z.string().trim().max(80).optional().nullable(),
  idempotencyKey: z.string().trim().min(8).max(100),
})

export const reversePaymentSchema = z.object({
  reversalReason: z.string().trim().min(3).max(200),
})
