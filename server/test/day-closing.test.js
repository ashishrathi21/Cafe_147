import assert from 'node:assert/strict'
import test from 'node:test'
import { validateClosingOverride } from '../src/services/day-closing-rules.js'

test('closing requires an admin reason when ended gaming sessions remain unpaid', () => {
  assert.throws(
    () => validateClosingOverride([{ billNumber: 'BILL-1' }], ''),
    (error) => error.status === 409,
  )
  assert.doesNotThrow(() => validateClosingOverride([{ billNumber: 'BILL-1' }], 'Owner approved'))
  assert.doesNotThrow(() => validateClosingOverride([], ''))
})
