import { z } from 'zod'

export const createTabSchema = z.object({
  tabName: z.string().trim().min(1).max(80),
  tableId: z.string().min(1).optional().nullable(),
  payers: z.array(z.string().trim().min(1).max(60)).optional().default([]),
})

export const updateTabSchema = z.object({
  tabName: z.string().trim().min(1).max(80).optional(),
  tableId: z.string().min(1).optional().nullable(),
})

export const addBillItemSchema = z.object({
  type: z.enum(['PRODUCT', 'ADJUSTMENT']).default('PRODUCT'),
  productId: z.string().min(1).optional(),
  variant: z.enum(['PACK', 'LOOSE']).optional(),
  description: z.string().trim().min(1).max(120).optional(),
  quantity: z.coerce.number().positive(),
  unitPrice: z.coerce.number().optional(),
  billPayerId: z.string().min(1).optional().nullable(),
})

export const addBillItemsSchema = z.object({
  items: z.array(z.object({
    productId: z.string().min(1),
    quantity: z.coerce.number().int().min(1).max(100),
    variant: z.enum(['PACK', 'LOOSE']).optional(),
  })).min(1).max(100),
  billPayerId: z.string().min(1).optional().nullable(),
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

export const setBillSettlementSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('SINGLE'),
    billPayerId: z.string().min(1),
  }),
  z.object({
    mode: z.literal('EQUAL'),
    splitPayerIds: z.array(z.string().min(1)).min(2),
  }),
  z.object({
    mode: z.literal('CUSTOM'),
    customShares: z.array(z.object({
      billPayerId: z.string().min(1),
      amount: z.coerce.number().min(0),
    })).min(1),
  }),
])

export const recordPaymentSchema = z.object({
  amount: z.coerce.number().positive(),
  method: z.enum(['CASH', 'UPI', 'CREDIT_CARD']),
  billPayerId: z.string().min(1).optional().nullable(),
  reference: z.string().trim().max(80).optional().nullable(),
  idempotencyKey: z.string().trim().min(8).max(100),
})

export const recordSplitPaymentsSchema = z.object({
  billPayerId: z.string().min(1).optional().nullable(),
  idempotencyKey: z.string().trim().min(8).max(90),
  payments: z.array(z.object({
    method: z.enum(['CASH', 'UPI', 'CREDIT_CARD']),
    amount: z.coerce.number().positive(),
    reference: z.string().trim().max(80).optional().nullable(),
  })).min(1).max(3),
})

export const reversePaymentSchema = z.object({
  reversalReason: z.string().trim().min(3).max(200),
})

export const closeTabSchema = z.object({
  writeOffReason: z.string().trim().min(3).max(200).optional(),
})
