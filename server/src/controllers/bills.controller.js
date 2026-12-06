import { addBillItem, addBillItems, assignBillItemPayers, getBillById, listBills, recordPayment, reversePayment, setBillPayers, voidBill } from '../services/bills.service.js'
import { asyncHandler } from '../utils/money.js'

export const getBills = asyncHandler(async (req, res) => {
  const bills = await listBills({ status: req.query.status, source: req.query.source })
  res.json({ bills })
})

export const getBill = asyncHandler(async (req, res) => {
  const bill = await getBillById(req.params.id)
  res.json({ bill })
})

export const postBillItem = asyncHandler(async (req, res) => {
  const bill = await addBillItem(req.params.id, req.validatedBody)
  res.status(201).json({ bill })
})

export const postBillItems = asyncHandler(async (req, res) => {
  const bill = await addBillItems(req.params.id, req.validatedBody.items)
  res.status(201).json({ bill })
})

export const putBillPayers = asyncHandler(async (req, res) => {
  const bill = await setBillPayers(req.params.id, req.validatedBody.payers)
  res.json({ bill })
})

export const putBillItemPayers = asyncHandler(async (req, res) => {
  const bill = await assignBillItemPayers(req.params.id, req.params.itemId, req.validatedBody)
  res.json({ bill })
})

export const postPayment = asyncHandler(async (req, res) => {
  const bill = await recordPayment(req.params.id, req.validatedBody, req.user.id)
  res.status(201).json({ bill })
})

export const postReversePayment = asyncHandler(async (req, res) => {
  const bill = await reversePayment(req.params.paymentId, req.validatedBody.reversalReason, req.user.id)
  res.json({ bill })
})

export const postVoidBill = asyncHandler(async (req, res) => {
  const bill = await voidBill(req.params.id)
  res.json({ bill })
})
