import assert from 'node:assert/strict'
import test from 'node:test'
import {
  calculateEqualPayerShares,
  calculatePayerAllocations,
  findPayerAllocationFloorViolations,
  hasUnassignedBillItems,
} from '../src/services/bill-allocation.js'

test('equal payer splits distribute every cent, including remainders', () => {
  assert.deepEqual(calculateEqualPayerShares(10, ['rahul', 'amit', 'karan']), [
    { billPayerId: 'rahul', amount: 3.34 },
    { billPayerId: 'amit', amount: 3.33 },
    { billPayerId: 'karan', amount: 3.33 },
  ])
})

test('payer allocations sum direct assignments and equal-split shares', () => {
  const allocations = calculatePayerAllocations([
    { lineTotal: 20, billPayerId: 'rahul', payerShares: [] },
    {
      lineTotal: 10,
      billPayerId: null,
      payerShares: [
        { billPayerId: 'amit', amount: 5 },
        { billPayerId: 'karan', amount: 5 },
      ],
    },
  ])

  assert.deepEqual([...allocations], [['rahul', 20], ['amit', 5], ['karan', 5]])
})

test('allocations cannot fall below succeeded payments, but reversed payments do not count', () => {
  const violations = findPayerAllocationFloorViolations(
    new Map([['rahul', 20], ['amit', 5]]),
    [{ id: 'rahul' }, { id: 'amit' }],
    [
      { billPayerId: 'rahul', amount: 20, status: 'SUCCEEDED' },
      { billPayerId: 'amit', amount: 8, status: 'REVERSED' },
    ],
  )

  assert.deepEqual(violations, [])
  assert.deepEqual(
    findPayerAllocationFloorViolations(
      new Map([['rahul', 19.99]]),
      [{ id: 'rahul' }],
      [{ billPayerId: 'rahul', amount: 20, status: 'SUCCEEDED' }],
    ),
    ['rahul'],
  )
})

test('items without a direct payer or split are identified as unassigned', () => {
  assert.equal(hasUnassignedBillItems([{ billPayerId: null, payerShares: [] }]), true)
  assert.equal(hasUnassignedBillItems([{ billPayerId: 'rahul', payerShares: [] }]), false)
  assert.equal(hasUnassignedBillItems([{
    billPayerId: null,
    payerShares: [{ billPayerId: 'rahul', amount: 5 }],
  }]), false)
})
