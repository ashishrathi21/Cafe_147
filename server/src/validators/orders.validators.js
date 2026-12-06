import { z } from 'zod'

const orderItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.coerce.number().int().min(1).max(100),
})

export const createOrderSchema = z.object({
  reference: z.string().trim().max(80).optional().nullable(),
  customerNote: z.string().trim().max(300).optional().nullable(),
  items: z.array(orderItemSchema).min(1, 'Select at least one item'),
})

export const updateOrderStatusSchema = z.object({
  status: z.enum(['PENDING', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED']),
})

export const attachOrderToBillSchema = z.object({
  billId: z.string().min(1),
})
