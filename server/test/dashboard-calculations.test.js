import assert from 'node:assert/strict'
import test from 'node:test'
import { buildSalesTrend } from '../src/services/dashboard-calculations.js'

test('sales trend groups bill items into seven IST business dates', () => {
  const trend = buildSalesTrend([
    { createdAt: new Date('2026-02-28T18:29:00.000Z'), lineTotal: 25 },
    { createdAt: new Date('2026-02-28T18:31:00.000Z'), lineTotal: 40 },
    { createdAt: new Date('2026-02-22T12:00:00.000Z'), lineTotal: 500 },
  ], '2026-03-02', 0)

  assert.equal(trend.length, 7)
  assert.equal(trend[0].date, '2026-02-24')
  assert.equal(trend.at(-1).date, '2026-03-02')
  assert.equal(trend.find((day) => day.date === '2026-02-28').total, 25)
  assert.equal(trend.find((day) => day.date === '2026-03-01').total, 40)
})

test('sales trend applies the configured cutoff to post-midnight items', () => {
  const trend = buildSalesTrend([
    { createdAt: new Date('2026-03-01T18:31:00.000Z'), lineTotal: 50 },
  ], '2026-03-02', 5)

  assert.equal(trend.find((day) => day.date === '2026-03-01').total, 50)
  assert.equal(trend.find((day) => day.date === '2026-03-02').total, 0)
})
