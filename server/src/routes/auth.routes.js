import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { currentUser, login, logout } from '../controllers/auth.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { ADMIN_ROLES } from '../config/roles.js'
import { validateRequest } from '../middleware/validate-request.js'
import { loginSchema } from '../validators/auth.validators.js'

const router = Router()
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please try again later.' },
})

router.post('/login', loginLimiter, validateRequest(loginSchema), login)
router.get('/me', authenticate, currentUser)
router.post('/logout', authenticate, logout)
router.get('/admin-check', authenticate, authorize(...ADMIN_ROLES), (req, res) => {
  res.json({ allowed: true })
})

export default router
