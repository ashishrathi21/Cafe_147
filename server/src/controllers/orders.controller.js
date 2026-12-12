import { attachOrderToBill, createCounterOrder, createPublicOrder, listLiveOrders, listOrders, updateOrderStatus } from '../services/orders.service.js'
import { asyncHandler } from '../utils/money.js'

export const postPublicOrder = asyncHandler(async (req, res) => {
  const order = await createPublicOrder(req.validatedBody)
  res.status(201).json({ order })
})

export const getOrders = asyncHandler(async (req, res) => {
  const orders = await listOrders({ status: req.query.status })
  res.json({ orders })
})

export const getLiveOrders = asyncHandler(async (req, res) => {
  const orders = await listLiveOrders()
  res.json({ orders })
})

export const postCounterOrder = asyncHandler(async (req, res) => {
  const result = await createCounterOrder(req.validatedBody, req.user.id)
  res.status(201).json(result)
})

export const patchOrderStatus = asyncHandler(async (req, res) => {
  const order = await updateOrderStatus(req.params.id, req.validatedBody.status, req.user.id)
  res.json({ order })
})

export const postAttachOrderToBill = asyncHandler(async (req, res) => {
  const result = await attachOrderToBill(req.params.id, req.validatedBody.billId, req.user.id)
  res.json(result)
})
