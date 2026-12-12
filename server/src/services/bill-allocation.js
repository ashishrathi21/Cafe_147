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

export function distributeTargetSharesAcrossItems(items, targetShares) {
  if (!items.length) return []

  const itemEntries = items.map((item) => ({
    itemId: item.id,
    cents: Math.round(toNumber(item.lineTotal) * 100),
  }))
  const totalItemCents = itemEntries.reduce((sum, entry) => sum + entry.cents, 0)
  const payerEntries = targetShares
    .map((entry) => ({
      billPayerId: entry.billPayerId,
      cents: Math.round(toNumber(entry.amount) * 100),
    }))
    .filter((entry) => entry.cents > 0)
  const totalTargetCents = payerEntries.reduce((sum, entry) => sum + entry.cents, 0)

  if (totalItemCents !== totalTargetCents) {
    throw new Error('Target shares must match total bill amount')
  }

  // Handle bills that include negative adjustment rows proportionally so every
  // item's shares sum to its exact lineTotal and every payer's shares sum to target.
  const hasNegativeItem = itemEntries.some((entry) => entry.cents < 0)
  if (hasNegativeItem) {
    if (totalTargetCents <= 0) {
      const fallbackPayerId = targetShares[0]?.billPayerId
      return itemEntries.map((entry) => ({
        itemId: entry.itemId,
        billPayerId: fallbackPayerId || null,
        shares: [],
      }))
    }
    const positiveItems = itemEntries.filter((entry) => entry.cents > 0)
    const negativeItems = itemEntries.filter((entry) => entry.cents < 0)
    const remainingTarget = new Map(payerEntries.map((entry) => [entry.billPayerId, entry.cents]))
    const resultByItem = new Map()

    for (const neg of negativeItems) {
      const negTotal = neg.cents // negative
      let allocated = 0
      const negShares = payerEntries.map((entry, idx) => {
        const shareCents = idx === payerEntries.length - 1
          ? negTotal - allocated
          : Math.round((negTotal * entry.cents) / totalTargetCents)
        allocated += shareCents
        remainingTarget.set(entry.billPayerId, (remainingTarget.get(entry.billPayerId) || 0) - shareCents)
        return { billPayerId: entry.billPayerId, cents: shareCents }
      }).filter((share) => share.cents !== 0)
      resultByItem.set(neg.itemId, negShares)
    }

    const remainingEntries = payerEntries.map((entry) => ({
      billPayerId: entry.billPayerId,
      remaining: remainingTarget.get(entry.billPayerId) || 0,
    }))
    for (const pos of positiveItems) {
      let need = pos.cents
      const shares = []
      for (const p of remainingEntries) {
        if (need <= 0) break
        if (p.remaining <= 0) continue
        const take = Math.min(need, p.remaining)
        shares.push({ billPayerId: p.billPayerId, cents: take })
        p.remaining -= take
        need -= take
      }
      resultByItem.set(pos.itemId, shares)
    }

    return itemEntries.map((entry) => {
      const shares = (resultByItem.get(entry.itemId) || []).map((s) => ({
        billPayerId: s.billPayerId,
        amount: s.cents / 100,
      }))
      return shares.length === 1
        ? { itemId: entry.itemId, billPayerId: shares[0].billPayerId, shares: [] }
        : { itemId: entry.itemId, billPayerId: null, shares }
    })
  }

  const remainingPayers = payerEntries.map((entry) => ({
    billPayerId: entry.billPayerId,
    remaining: entry.cents,
  }))
  let payerIndex = 0

  return itemEntries.map((entry) => {
    let need = entry.cents
    if (need === 0) {
      const firstId = payerEntries[0]?.billPayerId || targetShares[0]?.billPayerId || null
      return { itemId: entry.itemId, billPayerId: firstId, shares: [] }
    }
    const shares = []
    while (need > 0 && payerIndex < remainingPayers.length) {
      const current = remainingPayers[payerIndex]
      if (current.remaining <= 0) {
        payerIndex += 1
        continue
      }
      const take = Math.min(need, current.remaining)
      shares.push({ billPayerId: current.billPayerId, amount: take / 100 })
      current.remaining -= take
      need -= take
      if (current.remaining === 0) payerIndex += 1
    }

    if (shares.length === 1) {
      return { itemId: entry.itemId, billPayerId: shares[0].billPayerId, shares: [] }
    }
    return { itemId: entry.itemId, billPayerId: null, shares }
  })
}
