import { getBusinessSettings, updateBusinessSettings } from '../services/settings.service.js'
import { asyncHandler } from '../utils/money.js'

export const getSettings = asyncHandler(async (_req, res) => {
  const settings = await getBusinessSettings()
  res.json({ settings })
})

export const putSettings = asyncHandler(async (req, res) => {
  const settings = await updateBusinessSettings(req.validatedBody, req.user.id)
  res.json({ settings })
})
