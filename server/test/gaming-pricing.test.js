import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateSessionCharge } from '../src/services/gaming-pricing.js'
import { updatePricingRuleSchema } from '../src/validators/gaming.validators.js'

const startedAt = new Date('2026-01-01T10:00:00.000Z')

function timeBasedSession(overrides = {}) {
  return {
    pricingModeSnapshot: 'TIME_BASED',
    startedAt,
    ratePerIntervalSnapshot: 4,
    billingIntervalMinutesSnapshot: 1,
    minimumChargeSnapshot: null,
    fixedPriceSnapshot: null,
    ...overrides,
  }
}

test('time-based pricing charges for actual billable minutes', () => {
  const result = calculateSessionCharge(timeBasedSession(), new Date(startedAt.getTime() + 5 * 60_000))

  assert.equal(result.billableMinutes, 5)
  assert.equal(result.baseCharge, 20)
  assert.equal(result.finalCharge, 20)
})

test('zero-duration time-based sessions do not incur an implicit interval charge', () => {
  const result = calculateSessionCharge(timeBasedSession(), startedAt)

  assert.equal(result.billableIntervals, 0)
  assert.equal(result.finalCharge, 0)
})

test('time-based pricing rounds a partial billing interval up', () => {
  const result = calculateSessionCharge(
    timeBasedSession({ ratePerIntervalSnapshot: 10, billingIntervalMinutesSnapshot: 30 }),
    new Date(startedAt.getTime() + 31 * 60_000),
  )

  assert.equal(result.billableIntervals, 2)
  assert.equal(result.billableMinutes, 60)
  assert.equal(result.finalCharge, 20)
})

test('fixed pricing charges the configured amount regardless of duration', () => {
  const result = calculateSessionCharge(
    timeBasedSession({ pricingModeSnapshot: 'FIXED', fixedPriceSnapshot: 99.95 }),
    new Date(startedAt.getTime() + 5 * 60_000),
  )

  assert.equal(result.billableMinutes, null)
  assert.equal(result.finalCharge, 99.95)
})

test('minimum charge is applied after time-based usage is calculated', () => {
  const result = calculateSessionCharge(
    timeBasedSession({ minimumChargeSnapshot: 80 }),
    new Date(startedAt.getTime() + 5 * 60_000),
  )

  assert.equal(result.baseCharge, 20)
  assert.equal(result.adjustment, 60)
  assert.equal(result.finalCharge, 80)
})

test('currency rounding is applied once to the calculated interval total', () => {
  const result = calculateSessionCharge(
    timeBasedSession({ ratePerIntervalSnapshot: 0.3333 }),
    new Date(startedAt.getTime() + 3 * 60_000),
  )

  assert.equal(result.baseCharge, 1)
  assert.equal(result.finalCharge, 1)
  assert.equal(
    Math.round((result.invoiceBaseCharge + result.adjustment + Number.EPSILON) * 100) / 100,
    result.finalCharge,
  )
})

test('backend pricing validation accepts configured intervals and rejects unsupported values', () => {
  const valid = updatePricingRuleSchema.safeParse({
    pricingMode: 'TIME_BASED',
    ratePerInterval: 4.25,
    billingIntervalMinutes: 30,
    minimumCharge: null,
    fixedPrice: null,
    isActive: true,
  })
  const invalidInterval = updatePricingRuleSchema.safeParse({
    pricingMode: 'TIME_BASED',
    ratePerInterval: 4.25,
    billingIntervalMinutes: 5,
    minimumCharge: null,
    fixedPrice: null,
    isActive: true,
  })
  const invalidFixedPrice = updatePricingRuleSchema.safeParse({
    pricingMode: 'FIXED',
    ratePerInterval: null,
    billingIntervalMinutes: null,
    minimumCharge: null,
    fixedPrice: 0,
    isActive: true,
  })

  assert.equal(valid.success, true)
  assert.equal(invalidInterval.success, false)
  assert.equal(invalidFixedPrice.success, false)
})
