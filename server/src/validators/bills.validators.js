import { z } from 'zod'

export const addBillItemSchema = z.object({
  type: z.enum(['PRODUCT', 'ADJUSTMENT']).default('PRODUCT'),
  productId: z.string().min(1).optional(),
  description: z.string().trim().min(1).max(120).optional(),
  quantity: z.coerce.number().positive(),
  unitPrice: z.coerce.number().optional(),
})

export const setBillPayersSchema = z.object({
  payers: z.array(z.object({
    name: z.string().trim().min(1).max(60),
    allocated: z.coerce.number().min(0),
  })).min(1),
})

export const recordPaymentSchema = z.object({
  amount: z.coerce.number().positive(),
  method: z.enum(['CASH', 'UPI', 'CREDIT_CARD']),
  billPayerId: z.string().min(1).optional().nullable(),
  reference: z.string().trim().max(80).optional().nullable(),
  idempotencyKey: z.string().trim().min(8).max(100),
})

export const reversePaymentSchema = z.object({
  reversalReason: z.string().trim().min(3).max(200),
})
