import assert from 'node:assert/strict'
import test from 'node:test'
import { recordPaymentSchema } from '../src/validators/bills.validators.js'
import { createExpenseSchema } from '../src/validators/finance.validators.js'

test('payment and expense validators accept CASH, UPI, and CREDIT_CARD', () => {
  const payment = {
    amount: 100,
    method: 'CASH',
    idempotencyKey: 'cash-method-test',
  }
  const expense = {
    categoryId: 'utilities',
    amount: 100,
    description: 'test expense',
    method: 'UPI',
  }

  for (const method of ['CASH', 'UPI', 'CREDIT_CARD']) {
    assert.equal(recordPaymentSchema.safeParse({ ...payment, method }).success, true)
    assert.equal(createExpenseSchema.safeParse({ ...expense, method }).success, true)
  }
  assert.equal(recordPaymentSchema.safeParse({ ...payment, method: 'CRYPTO' }).success, false)
  assert.equal(createExpenseSchema.safeParse({ ...expense, method: 'BARTER' }).success, false)
})
