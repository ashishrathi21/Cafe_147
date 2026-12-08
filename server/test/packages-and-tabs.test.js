import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateSessionCharge, isPeakWindow } from '../src/services/gaming-pricing.js'
import { calculatePayerAllocations } from '../src/services/bill-allocation.js'

const start = new Date('2026-12-06T10:00:00.000Z')

function packageSession(overrides = {}) {
  return {
    packageId: 'pkg-1',
    pricingModeSnapshot: 'FIXED',
    startedAt: start,
    allottedMinutesSnapshot: 60,
    maxPlayersSnapshot: 4,
    extraPlayerChargeSnapshot: 0,
    overtimeRateSnapshot: null,
    overtimeIntervalSnapshot: 15,
    fixedPriceSnapshot: 300,
    extraChargeTotal: 0,
    playerCount: 4,
    ...overrides,
  }
}

test('Snooker, Pool, and PlayStation packages calculate exact base, RD extra-player, and overtime charges', () => {
  // Snooker 60m = 300
  assert.equal(calculateSessionCharge(packageSession(), new Date(start.getTime() + 55 * 60_000)).finalCharge, 300)
  // Pool 60m = 250
  assert.equal(calculateSessionCharge(packageSession({ fixedPriceSnapshot: 250 }), new Date(start.getTime() + 60 * 60_000)).finalCharge, 250)
  // RD 60m with 6 players (2 extra * 50 = 100) => 400
  const rdSession = packageSession({
    fixedPriceSnapshot: 300,
    maxPlayersSnapshot: 4,
    extraPlayerChargeSnapshot: 50,
    playerCount: 6,
  })
  assert.equal(calculateSessionCharge(rdSession, new Date(start.getTime() + 60 * 60_000)).finalCharge, 400)

  // Overtime: 20 min over 60m with 15m rounding @ 75/interval => 2 intervals = 150 overtime
  const overtimeSession = packageSession({
    fixedPriceSnapshot: 300,
    overtimeRateSnapshot: 75,
    overtimeIntervalSnapshot: 15,
  })
  const ot = calculateSessionCharge(overtimeSession, new Date(start.getTime() + 80 * 60_000))
  assert.equal(ot.overtimeMinutes, 20)
  assert.equal(ot.overtimeIntervals, 2)
  assert.equal(ot.overtimeCharge, 150)
  assert.equal(ot.finalCharge, 450)
})

test('peak hour pricing only activates when configured by admin', () => {
  assert.equal(isPeakWindow(new Date('2026-12-06T14:00:00.000Z'), { peakHoursEnabled: false }), false)
  assert.equal(isPeakWindow(new Date('2026-12-06T14:00:00.000Z'), {
    peakHoursEnabled: true,
    peakWeekendDays: 'SAT,SUN',
    peakStartTime: '17:00',
    peakEndTime: '23:00',
  }), true)
})

test('consolidated group tab allocates exact payer totals for Cafe 147 scenario (610 total)', () => {
  const items = [
    { id: 'i1', lineTotal: 300, billPayerId: 'rahul', payerShares: [] }, // Snooker
    { id: 'i2', lineTotal: 50, billPayerId: 'amit', payerShares: [] },   // Masala Chai x2
    { id: 'i3', lineTotal: 110, billPayerId: 'amit', payerShares: [] },  // Cold Coffee
    { id: 'i4', lineTotal: 130, billPayerId: 'karan', payerShares: [] }, // Peri Peri Fries
    { id: 'i5', lineTotal: 20, billPayerId: 'rahul', payerShares: [] },  // Cigarettes
  ]
  const allocations = calculatePayerAllocations(items)
  assert.equal(allocations.get('rahul'), 320)
  assert.equal(allocations.get('amit'), 160)
  assert.equal(allocations.get('karan'), 130)
  assert.equal(allocations.get('rahul') + allocations.get('amit') + allocations.get('karan'), 610)
})
