import { z } from 'zod'

const optionalMoneySchema = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? null : value),
  z.coerce.number().min(0).max(9_999_999_999.99).multipleOf(0.01).nullable(),
)

const optionalRateSchema = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? null : value),
  z.coerce.number().positive().max(99_999_999.9999).multipleOf(0.0001).nullable(),
)

export const gameTypeParamSchema = z.object({
  gameType: z.enum(['SNOOKER', 'POOL', 'PLAYSTATION']),
})

export const resourceIdParamSchema = z.object({
  id: z.string().min(1),
})

export const reservationIdParamSchema = z.object({
  reservationId: z.string().min(1),
})

export const updatePricingRuleSchema = z.object({
  pricingMode: z.enum(['TIME_BASED', 'FIXED']),
  ratePerInterval: optionalRateSchema,
  billingIntervalMinutes: z.preprocess(
    (value) => (value === '' || value === null ? null : value),
    z.coerce.number().int().nullable(),
  ),
  minimumCharge: optionalMoneySchema,
  fixedPrice: optionalMoneySchema,
  isActive: z.boolean(),
}).strict().superRefine((rule, context) => {
  if (rule.pricingMode === 'TIME_BASED') {
    if (rule.ratePerInterval === null || rule.ratePerInterval === undefined) {
      context.addIssue({ code: 'custom', path: ['ratePerInterval'], message: 'A positive rate is required' })
    }
    if (![1, 15, 30, 60].includes(rule.billingIntervalMinutes)) {
      context.addIssue({ code: 'custom', path: ['billingIntervalMinutes'], message: 'Choose 1, 15, 30, or 60 minutes' })
    }
    if (rule.fixedPrice !== null && rule.fixedPrice !== undefined) {
      context.addIssue({ code: 'custom', path: ['fixedPrice'], message: 'Fixed price is only used in fixed mode' })
    }
  } else {
    if (rule.fixedPrice === null || rule.fixedPrice === undefined || rule.fixedPrice <= 0) {
      context.addIssue({ code: 'custom', path: ['fixedPrice'], message: 'A positive fixed price is required' })
    }
    if (rule.ratePerInterval !== null && rule.ratePerInterval !== undefined) {
      context.addIssue({ code: 'custom', path: ['ratePerInterval'], message: 'Rate is only used in time-based mode' })
    }
    if (rule.billingIntervalMinutes !== null && rule.billingIntervalMinutes !== undefined) {
      context.addIssue({ code: 'custom', path: ['billingIntervalMinutes'], message: 'Billing interval is only used in time-based mode' })
    }
    if (rule.minimumCharge !== null && rule.minimumCharge !== undefined) {
      context.addIssue({ code: 'custom', path: ['minimumCharge'], message: 'Minimum charge is only used in time-based mode' })
    }
  }
})

export const createResourceSchema = z.object({
  name: z.string().trim().min(2).max(50),
  gameType: z.enum(['SNOOKER', 'POOL', 'PLAYSTATION']),
  displayOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
})

export const updateResourceSchema = createResourceSchema.partial()

export const createReservationSchema = z.object({
  customerName: z.string().trim().min(1).max(80),
  reservedFor: z.string().datetime(),
  durationMinutes: z.coerce.number().int().min(1).max(600),
  notes: z.string().trim().max(300).optional().nullable(),
})

export const resourceMaintenanceSchema = z.object({
  reason: z.string().trim().min(3).max(300),
})

export const updatePackageSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  durationMinutes: z.coerce.number().int().min(1).max(600).optional(),
  maxPlayers: z.preprocess((v) => (v === '' || v === null ? null : v), z.coerce.number().int().min(1).max(20).nullable().optional()),
  controllerCount: z.preprocess((v) => (v === '' || v === null ? null : v), z.coerce.number().int().min(1).max(4).nullable().optional()),
  basePrice: z.coerce.number().positive().optional(),
  peakPrice: optionalMoneySchema.optional(),
  extraPlayerCharge: z.coerce.number().min(0).optional(),
  extraPlayerApplies: z.boolean().optional(),
  overtimeRatePerInterval: optionalMoneySchema.optional(),
  overtimeIntervalMinutes: z.preprocess(
    (v) => (v === '' || v === null ? null : v),
    z.coerce.number().int().refine((n) => [15, 30].includes(n), 'Choose 15 or 30 minutes').nullable().optional(),
  ),
  isActive: z.boolean().optional(),
})

const playerInputSchema = z.object({
  displayName: z.string().trim().min(1).max(60),
  teamName: z.string().trim().max(40).optional().nullable(),
  isResponsibleForCharge: z.boolean().default(false),
})

export const startSessionSchema = z.object({
  gameType: z.enum(['SNOOKER', 'POOL', 'PLAYSTATION']),
  resourceId: z.string().min(1).optional(),
  resourceLabel: z.string().trim().min(1).max(40).optional(),
  reservationId: z.string().min(1).optional().nullable(),
  packageId: z.string().min(1).optional(),
  billId: z.string().min(1).optional().nullable(),
  tabName: z.string().trim().max(80).optional().nullable(),
  tableId: z.string().min(1).optional().nullable(),
  playerGroup: z.string().trim().max(80).optional().nullable(),
  paymentResponsibility: z.enum(['INDIVIDUAL_PLAYER', 'LOSING_PLAYER', 'LOSING_TEAM', 'GROUP']).default('GROUP'),
  responsibilityLabel: z.string().trim().max(80).optional().nullable(),
  currentGameTitle: z.string().trim().max(80).optional().nullable(),
  notes: z.string().trim().max(300).optional().nullable(),
  allowPlayerOverride: z.boolean().optional().default(false),
  players: z.array(playerInputSchema).min(1, 'Add at least one player'),
})

export const endSessionSchema = z.object({
  notes: z.string().trim().max(300).optional().nullable(),
  responsiblePlayerIds: z.array(z.string().min(1)).optional(),
  extraChargeAmount: z.coerce.number().min(0).optional().default(0),
  extraChargeReason: z.string().trim().max(200).optional().nullable(),
})

export const switchGameSchema = z.object({
  gameTitle: z.string().trim().min(1).max(80),
  adminOverride: z.boolean().optional().default(false),
})

export const sessionExtraChargeSchema = z.object({
  amount: z.coerce.number().positive(),
  reason: z.string().trim().min(3).max(200),
})

export const addSessionPlayerSchema = playerInputSchema

export const cancelSessionSchema = z.object({
  notes: z.string().trim().max(300).optional().nullable(),
})
