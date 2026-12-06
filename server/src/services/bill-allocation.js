import { roundMoney, toNumber } from '../utils/money.js'

export function calculateEqualPayerShares(amount, payerIds) {
  if (payerIds.length === 0) return []

  const totalCents = Math.round(roundMoney(amount) * 100)
  const sign = Math.sign(totalCents)
  const absoluteCents = Math.abs(totalCents)
  const baseCents = Math.floor(absoluteCents / payerIds.length)
  const remainderCents = absoluteCents % payerIds.length

  return payerIds.map((billPayerId, index) => ({
    billPayerId,
    amount: sign * (baseCents + (index < remainderCents ? 1 : 0)) / 100,
  }))
}

export function calculatePayerAllocations(items) {
  const allocations = new Map()

  for (const item of items) {
    if (item.billPayerId) {
      allocations.set(
        item.billPayerId,
        roundMoney((allocations.get(item.billPayerId) || 0) + toNumber(item.lineTotal)),
      )
    }

    for (const share of item.payerShares || []) {
      allocations.set(
        share.billPayerId,
        roundMoney((allocations.get(share.billPayerId) || 0) + toNumber(share.amount)),
      )
    }
  }

  return allocations
}

export function findPayerAllocationFloorViolations(allocations, payers, payments) {
  const paidByPayer = new Map()
  for (const payment of payments) {
    if (payment.status !== 'SUCCEEDED' || !payment.billPayerId) continue
    paidByPayer.set(
      payment.billPayerId,
      roundMoney((paidByPayer.get(payment.billPayerId) || 0) + toNumber(payment.amount)),
    )
  }

  return payers
    .filter((payer) => (allocations.get(payer.id) || 0) + 0.001 < (paidByPayer.get(payer.id) || 0))
    .map((payer) => payer.id)
}

export function hasUnassignedBillItems(items) {
  return items.some((item) =>
    !item.billPayerId && (item.payerShares || []).length === 0,
  )
}
