import { cancelSession, endSession, listPricingRules, listSessions, startSession, updatePricingRule } from '../services/gaming.service.js'
import { asyncHandler } from '../utils/money.js'

export const getPricingRules = asyncHandler(async (req, res) => {
  const rules = await listPricingRules()
  res.json({ rules })
})

export const putPricingRule = asyncHandler(async (req, res) => {
  const rule = await updatePricingRule(req.params.gameType, req.validatedBody)
  res.json({ rule })
})

export const getSessions = asyncHandler(async (req, res) => {
  const sessions = await listSessions({ status: req.query.status })
  res.json({ sessions })
})

export const postSession = asyncHandler(async (req, res) => {
  const session = await startSession(req.validatedBody, req.user.id)
  res.status(201).json({ session })
})

export const postEndSession = asyncHandler(async (req, res) => {
  const result = await endSession(req.params.id, req.validatedBody, req.user.id)
  res.json(result)
})

export const postCancelSession = asyncHandler(async (req, res) => {
  const session = await cancelSession(req.params.id, req.validatedBody)
  res.json({ session })
})
