import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { getPublicMenu } from '../controllers/catalog.controller.js'
import { postPublicOrder } from '../controllers/orders.controller.js'
import { validateRequest } from '../middleware/validate-request.js'
import { createOrderSchema } from '../validators/orders.validators.js'

const router = Router()
const publicOrderLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many QR orders submitted. Please ask staff at the counter.' },
})

router.get('/menu', getPublicMenu)
router.post('/orders', publicOrderLimiter, validateRequest(createOrderSchema), postPublicOrder)

export default router
