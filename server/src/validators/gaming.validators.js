import { z } from 'zod'

const optionalMoneySchema = z.preprocess(
  (value) => value === '' || value === null ? null : value,
  z.coerce.number().min(0).max(9_999_999_999.99).multipleOf(0.01).nullable(),
)

const optionalRateSchema = z.preprocess(
  (value) => value === '' || value === null ? null : value,
  z.coerce.number().positive().max(99_999_999.9999).multipleOf(0.0001).nullable(),
)

export const gameTypeParamSchema = z.object({
  gameType: z.enum(['SNOOKER', 'POOL', 'PLAYSTATION']),
})

export const updatePricingRuleSchema = z.object({
  pricingMode: z.enum(['TIME_BASED', 'FIXED']),
  ratePerInterval: optionalRateSchema,
  billingIntervalMinutes: z.preprocess(
    (value) => value === '' || value === null ? null : value,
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
    if (![1, 30, 60].includes(rule.billingIntervalMinutes)) {
      context.addIssue({ code: 'custom', path: ['billingIntervalMinutes'], message: 'Choose 1, 30, or 60 minutes' })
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

const playerInputSchema = z.object({
  displayName: z.string().trim().min(1).max(60),
  teamName: z.string().trim().max(40).optional().nullable(),
  isResponsibleForCharge: z.boolean().default(false),
})

export const startSessionSchema = z.object({
  gameType: z.enum(['SNOOKER', 'POOL', 'PLAYSTATION']),
  resourceLabel: z.string().trim().min(1).max(40),
  playerGroup: z.string().trim().max(80).optional().nullable(),
  paymentResponsibility: z.enum(['INDIVIDUAL_PLAYER', 'LOSING_PLAYER', 'LOSING_TEAM', 'GROUP']),
  responsibilityLabel: z.string().trim().max(80).optional().nullable(),
  notes: z.string().trim().max(300).optional().nullable(),
  players: z.array(playerInputSchema).min(1, 'Add at least one player'),
})

export const endSessionSchema = z.object({
  notes: z.string().trim().max(300).optional().nullable(),
  responsiblePlayerIds: z.array(z.string().min(1)).optional(),
})

export const cancelSessionSchema = z.object({
  notes: z.string().trim().max(300).optional().nullable(),
})
