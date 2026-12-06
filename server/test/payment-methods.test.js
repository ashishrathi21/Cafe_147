import assert from 'node:assert/strict'
import test from 'node:test'
import { recordPaymentSchema } from '../src/validators/bills.validators.js'
import { createExpenseSchema } from '../src/validators/finance.validators.js'

test('new payment and expense validators accept cash and UPI but reject credit card', () => {
  const payment = {
    amount: 10,
    method: 'CASH',
    idempotencyKey: 'cash-method-test',
  }
  const expense = {
    categoryId: 'utilities',
    amount: 10,
    description: 'test expense',
    method: 'UPI',
  }

  assert.equal(recordPaymentSchema.safeParse(payment).success, true)
  assert.equal(recordPaymentSchema.safeParse({ ...payment, method: 'UPI' }).success, true)
  assert.equal(recordPaymentSchema.safeParse({ ...payment, method: 'CREDIT_CARD' }).success, false)
  assert.equal(createExpenseSchema.safeParse(expense).success, true)
  assert.equal(createExpenseSchema.safeParse({ ...expense, method: 'CASH' }).success, true)
  assert.equal(createExpenseSchema.safeParse({ ...expense, method: 'CREDIT_CARD' }).success, false)
})
