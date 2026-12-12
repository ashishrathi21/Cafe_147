import { z } from 'zod'

const orderItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.coerce.number().int().min(1).max(100),
  variant: z.enum(['PACK', 'LOOSE']).optional(),
})

export const createOrderSchema = z.object({
  tableCode: z.string().trim().max(40).optional().nullable(),
  reference: z.string().trim().max(80).optional().nullable(),
  customerNote: z.string().trim().max(300).optional().nullable(),
  items: z.array(orderItemSchema).min(1, 'Select at least one item'),
})

export const updateOrderStatusSchema = z.object({
  status: z.enum(['PENDING', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED']),
})

export const attachOrderSchema = z.object({
  billId: z.string().min(1),
})

export const createTableSchema = z.object({
  tableNumber: z.coerce.number().int().min(1).max(500),
  name: z.string().trim().min(1).max(50),
  area: z.string().trim().min(1).max(50).default('Main Floor'),
  qrEnabled: z.boolean().default(true),
  isActive: z.boolean().default(true),
})

export const updateTableSchema = createTableSchema.partial()
