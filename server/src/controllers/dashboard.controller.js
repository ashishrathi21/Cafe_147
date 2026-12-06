import { getDashboardOverview } from '../services/dashboard.service.js'
import { asyncHandler } from '../utils/money.js'

export const getDashboard = asyncHandler(async (req, res) => {
  const overview = await getDashboardOverview()
  res.json(overview)
})
