import { z } from 'zod'

const optionalText = (max) => z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : v),
  z.string().trim().max(max).nullable().optional(),
)

export const updateSettingsSchema = z.object({
  businessName: z.string().trim().min(2).max(80).optional(),
  cafeTagline: optionalText(120),
  businessAddress: optionalText(200),
  businessCity: optionalText(80),
  businessPhone: optionalText(40),
  businessEmail: optionalText(120),
  gstRate: z.coerce.number().min(0).max(100).optional(),
  serviceChargeRate: z.coerce.number().min(0).max(100).optional(),
  receiptFooter: optionalText(200),
  upiId: optionalText(120),
  defaultOpeningCash: z.coerce.number().min(0).max(99_999_999.99).optional(),
  qrOrderingEnabled: z.boolean().optional(),
  overtimeRoundingMinutes: z.coerce.number().int().refine((n) => [15, 30].includes(n), 'Choose 15 or 30 minutes').optional(),
  peakHoursEnabled: z.boolean().optional(),
  peakWeekendDays: z.string().trim().max(40).optional(),
  peakStartTime: optionalText(10),
  peakEndTime: optionalText(10),
  rdExtraChargeOn30Min: z.boolean().optional(),
  allowOvernightTabs: z.boolean().optional(),
  allowMultipleGroupsPerTable: z.boolean().optional(),
  staffCanRecordExpenses: z.boolean().optional(),
})
