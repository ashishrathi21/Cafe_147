import {
  addBillItem,
  addBillItems,
  assignBillItemPayers,
  closeTab,
  createGroupTab,
  getBillById,
  listBills,
  recordPayment,
  recordSplitPayments,
  reversePayment,
  setBillPayers,
  setBillSettlement,
  updateGroupTab,
  voidBill,
} from '../services/bills.service.js'
import { asyncHandler } from '../utils/money.js'

export const getBills = asyncHandler(async (req, res) => {
  const result = await listBills({
    status: req.query.status,
    source: req.query.source,
    search: req.query.search,
    page: req.query.page === undefined ? undefined : Number(req.query.page),
    pageSize:
      req.query.pageSize === undefined ? undefined : Number(req.query.pageSize),
  })
  res.json(result)
})

export const getBill = asyncHandler(async (req, res) => {
  const bill = await getBillById(req.params.id)
  res.json({ bill })
})

export const postGroupTab = asyncHandler(async (req, res) => {
  const bill = await createGroupTab(req.validatedBody, req.user.id)
  res.status(201).json({ bill })
})

export const patchGroupTab = asyncHandler(async (req, res) => {
  const bill = await updateGroupTab(req.params.id, req.validatedBody, req.user.id)
  res.json({ bill })
})

export const postBillItem = asyncHandler(async (req, res) => {
  const bill = await addBillItem(req.params.id, req.validatedBody, req.user.id)
  res.status(201).json({ bill })
})

export const postBillItems = asyncHandler(async (req, res) => {
  const bill = await addBillItems(req.params.id, req.validatedBody.items, req.validatedBody.billPayerId, req.user.id)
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

export const putBillSettlement = asyncHandler(async (req, res) => {
  const bill = await setBillSettlement(req.params.id, req.validatedBody, req.user.id)
  res.json({ bill })
})

export const postPayment = asyncHandler(async (req, res) => {
  const bill = await recordPayment(req.params.id, req.validatedBody, req.user.id)
  res.status(201).json({ bill })
})

export const postSplitPayments = asyncHandler(async (req, res) => {
  const bill = await recordSplitPayments(req.params.id, req.validatedBody, req.user.id)
  res.status(201).json({ bill })
})

export const postCloseTab = asyncHandler(async (req, res) => {
  const bill = await closeTab(req.params.id, req.validatedBody, req.user)
  res.json({ bill })
})

export const postReversePayment = asyncHandler(async (req, res) => {
  const bill = await reversePayment(req.params.paymentId, req.validatedBody.reversalReason, req.user.id)
  res.json({ bill })
})

export const postVoidBill = asyncHandler(async (req, res) => {
  const bill = await voidBill(req.params.id, req.user.id)
  res.json({ bill })
})
