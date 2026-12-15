import assert from 'node:assert/strict'
import test from 'node:test'
import { getBusinessDate, getBusinessDayBounds, getBusinessPeriodBounds, getNextIstMidnight } from '../src/utils/time.js'

test('IST business dates follow local midnight across UTC date boundaries', () => {
  assert.equal(getBusinessDate(new Date('2026-03-01T18:29:00.000Z')), '2026-03-01')
  assert.equal(getBusinessDate(new Date('2026-03-01T18:31:00.000Z')), '2026-03-02')
})

test('configured cutoff assigns post-midnight sales to the previous business date', () => {
  assert.equal(getBusinessDate(new Date('2026-03-01T18:31:00.000Z'), 5), '2026-03-01')
  assert.equal(getBusinessDate(new Date('2026-03-01T23:29:00.000Z'), 5), '2026-03-01')
  assert.equal(getBusinessDate(new Date('2026-03-01T23:30:00.000Z'), 5), '2026-03-02')
})

test('business day bounds span exactly the selected IST business day', () => {
  const { start, end, businessDate } = getBusinessDayBounds('2026-03-01', 0)
  assert.equal(start.toISOString(), '2026-02-28T18:30:00.000Z')
  assert.equal(end.toISOString(), '2026-03-01T18:29:59.999Z')
  assert.equal(businessDate.toISOString(), '2026-03-01T00:00:00.000Z')
})

test('menu specials expire at the next IST midnight', () => {
  assert.equal(getNextIstMidnight(new Date('2026-03-01T18:29:00.000Z')).toISOString(), '2026-03-01T18:30:00.000Z')
  assert.equal(getNextIstMidnight(new Date('2026-03-01T18:30:00.000Z')).toISOString(), '2026-03-02T18:30:00.000Z')
})

test('today and yesterday report periods use the configured business cutoff', () => {
  const now = new Date('2026-06-07T18:31:00.000Z')
  const today = getBusinessPeriodBounds('today', { now, cutoffHour: 5 })
  const yesterday = getBusinessPeriodBounds('yesterday', { now, cutoffHour: 5 })
  assert.equal(today.start.toISOString(), '2026-06-06T23:30:00.000Z')
  assert.equal(today.end.toISOString(), '2026-06-07T23:29:59.999Z')
  assert.equal(yesterday.start.toISOString(), '2026-06-05T23:30:00.000Z')
  assert.equal(yesterday.end.toISOString(), '2026-06-06T23:29:59.999Z')
})

test('week, month, and year periods start at the expected IST business dates', () => {
  const now = new Date('2026-06-09T18:31:00.000Z')
  // Week is the trailing seven business days (today inclusive): 2026-06-09 back to 2026-06-03.
  assert.equal(getBusinessPeriodBounds('week', { now, cutoffHour: 5 }).start.toISOString(), '2026-06-02T23:30:00.000Z')
  assert.equal(getBusinessPeriodBounds('week', { now, cutoffHour: 5 }).end.toISOString(), '2026-06-09T23:29:59.999Z')
  assert.equal(getBusinessPeriodBounds('month', { now, cutoffHour: 5 }).start.toISOString(), '2026-05-31T23:30:00.000Z')
  assert.equal(getBusinessPeriodBounds('year', { now, cutoffHour: 5 }).start.toISOString(), '2025-12-31T23:30:00.000Z')
})
