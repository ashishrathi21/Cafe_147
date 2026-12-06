import { z } from 'zod'

export const updateSettingsSchema = z.object({
  upiId: z.string().trim().max(120).optional().nullable(),
  defaultOpeningCash: z.coerce.number().min(0).max(99999999.99),
})
