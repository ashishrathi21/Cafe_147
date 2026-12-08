import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateReportSummary, getBillPaymentMethodLabel } from '../src/services/report-calculations.js'

test('report summary cash and UPI totals reconcile to successful non-void payments', () => {
  const bills = [
    {
      id: 'sale',
      status: 'PARTIALLY_PAID',
      createdAt: new Date('2026-12-06T10:00:00.000Z'),
      payments: [
        { status: 'SUCCEEDED', method: 'CASH' },
        { status: 'SUCCEEDED', method: 'UPI' },
      ],
      items: [
        { type: 'GAMING', createdAt: new Date('2026-12-06T10:00:00.000Z'), lineTotal: 500 },
        {
          type: 'PRODUCT',
          createdAt: new Date('2026-12-06T10:00:00.000Z'),
          lineTotal: 100,
          product: { category: { type: 'FOOD' } },
        },
      ],
    },
    {
      id: 'void',
      status: 'VOID',
      createdAt: new Date('2026-12-06T10:00:00.000Z'),
      payments: [],
      items: [{ type: 'GAMING', lineTotal: 900 }],
    },
  ]
  const payments = [
    { status: 'SUCCEEDED', method: 'CASH', amount: 300, createdAt: new Date('2026-12-06T10:10:00.000Z'), bill: { status: 'PARTIALLY_PAID' } },
    { status: 'SUCCEEDED', method: 'UPI', amount: 200, createdAt: new Date('2026-12-06T10:11:00.000Z'), bill: { status: 'PARTIALLY_PAID' } },
    { status: 'REVERSED', method: 'UPI', amount: 50, createdAt: new Date('2026-12-06T10:12:00.000Z'), bill: { status: 'PARTIALLY_PAID' } },
    { status: 'SUCCEEDED', method: 'CASH', amount: 900, createdAt: new Date('2026-12-06T10:13:00.000Z'), bill: { status: 'VOID' } },
  ]
  const rows = calculateReportSummary({
    bills,
    payments,
    expenses: [{ spentAt: new Date('2026-12-06T10:00:00.000Z'), amount: 50 }],
    outstandingBills: [{ ...bills[0], total: 600, amountPaid: 500 }],
    period: 'today',
  })

  const cashAndUpi = rows
    .filter((row) => row.Metric === 'Payments')
    .reduce((sum, row) => sum + row.Amount, 0)
  const succeededNonVoidPayments = payments
    .filter((payment) => payment.status === 'SUCCEEDED' && payment.bill.status !== 'VOID')
    .reduce((sum, payment) => sum + payment.amount, 0)

  assert.equal(cashAndUpi, succeededNonVoidPayments)
  assert.equal(cashAndUpi, 500)
  assert.equal(rows.find((row) => row.Metric === 'Operating surplus (sales less expenses)').Amount, 550)
  assert.equal(rows.some((row) => row.Metric === 'Sales' && row['Category Type'] === 'GAMING' && row.Amount === 900), false)
})

test('mixed payment methods are shown together on sales detail', () => {
  assert.equal(getBillPaymentMethodLabel({
    payments: [
      { status: 'SUCCEEDED', method: 'UPI' },
      { status: 'SUCCEEDED', method: 'CASH' },
      { status: 'REVERSED', method: 'CREDIT_CARD' },
    ],
  }), 'CASH+UPI')
  assert.equal(getBillPaymentMethodLabel({ payments: [] }), 'UNPAID')
})
