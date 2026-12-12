import {
  addPlayerToSession,
  addSessionExtraCharge,
  attachSessionToTab,
  cancelSession,
  cancelReservation,
  createResource,
  createReservation,
  deleteResource,
  endSession,
  getResourceHistory,
  listPackages,
  listPricingRules,
  listResources,
  listSessions,
  restoreResource,
  startSession,
  startResourceMaintenance,
  switchSessionGame,
  updatePackage,
  updatePricingRule,
  updateResource,
} from '../services/gaming.service.js'
import { asyncHandler } from '../utils/money.js'

export const getResources = asyncHandler(async (req, res) => {
  const resources = await listResources()
  res.json({ resources })
})

export const postResource = asyncHandler(async (req, res) => {
  const resource = await createResource(req.validatedBody, req.user.id)
  res.status(201).json({ resource })
})

export const patchResource = asyncHandler(async (req, res) => {
  const resource = await updateResource(req.params.id, req.validatedBody, req.user.id)
  res.json({ resource })
})

export const deleteResourceHandler = asyncHandler(async (req, res) => {
  await deleteResource(req.params.id, req.user.id)
  res.status(204).end()
})

export const postResourceReservation = asyncHandler(async (req, res) => {
  const reservation = await createReservation(req.params.id, req.validatedBody, req.user.id)
  res.status(201).json({ reservation })
})

export const postCancelReservation = asyncHandler(async (req, res) => {
  const reservation = await cancelReservation(req.params.reservationId, req.user.id)
  res.json({ reservation })
})

export const getResourceHistoryHandler = asyncHandler(async (req, res) => {
  const history = await getResourceHistory(req.params.id)
  res.json({ history })
})

export const postResourceMaintenance = asyncHandler(async (req, res) => {
  const maintenance = await startResourceMaintenance(req.params.id, req.validatedBody, req.user.id)
  res.status(201).json({ maintenance })
})

export const postRestoreResource = asyncHandler(async (req, res) => {
  const maintenance = await restoreResource(req.params.id, req.user.id)
  res.json({ maintenance })
})

export const getPackages = asyncHandler(async (req, res) => {
  const packages = await listPackages()
  res.json({ packages })
})

export const patchPackage = asyncHandler(async (req, res) => {
  const pkg = await updatePackage(req.params.id, req.validatedBody, req.user.id)
  res.json({ pkg })
})

export const getPricingRules = asyncHandler(async (req, res) => {
  const rules = await listPricingRules()
  res.json({ rules })
})

export const putPricingRule = asyncHandler(async (req, res) => {
  const rule = await updatePricingRule(req.params.gameType, req.validatedBody, req.user.id)
  res.json({ rule })
})

export const getSessions = asyncHandler(async (req, res) => {
  const sessions = await listSessions({ status: req.query.status })
  res.json({ sessions })
})

export const postSession = asyncHandler(async (req, res) => {
  const session = await startSession(req.validatedBody, req.user)
  res.status(201).json({ session })
})

export const postSwitchGame = asyncHandler(async (req, res) => {
  const session = await switchSessionGame(req.params.id, req.validatedBody, req.user)
  res.json({ session })
})

export const postSessionExtraCharge = asyncHandler(async (req, res) => {
  const session = await addSessionExtraCharge(req.params.id, req.validatedBody, req.user)
  res.json({ session })
})

export const postSessionPlayer = asyncHandler(async (req, res) => {
  const session = await addPlayerToSession(req.params.id, req.validatedBody, req.user)
  res.status(201).json({ session })
})

export const postAttachSessionTab = asyncHandler(async (req, res) => {
  const session = await attachSessionToTab(req.params.id, req.validatedBody.billId, req.user.id)
  res.json({ session })
})

export const postEndSession = asyncHandler(async (req, res) => {
  const result = await endSession(req.params.id, req.validatedBody, req.user.id)
  res.json(result)
})

export const postCancelSession = asyncHandler(async (req, res) => {
  const session = await cancelSession(req.params.id, req.validatedBody, req.user.id)
  res.json({ session })
})
