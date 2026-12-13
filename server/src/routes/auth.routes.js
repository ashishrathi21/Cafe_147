import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import {
  changePassword,
  currentUser,
  disableTwoFactor,
  enableTwoFactor,
  login,
  logout,
  setupTwoFactor,
  verifyTwoFactorLogin,
} from '../controllers/auth.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { ADMIN_ROLES } from '../config/roles.js'
import { validateRequest } from '../middleware/validate-request.js'
import {
  changePasswordSchema,
  loginSchema,
  twoFactorCodeSchema,
  verifyTwoFactorSchema,
} from '../validators/auth.validators.js'

const router = Router()
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please try again later.' },
})
const twoFactorLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many verification attempts. Please try again later.' },
})

router.post('/login', loginLimiter, validateRequest(loginSchema), login)
router.post('/login/2fa', twoFactorLimiter, validateRequest(verifyTwoFactorSchema), verifyTwoFactorLogin)
router.get('/me', authenticate, currentUser)
router.post('/logout', authenticate, logout)
router.post('/change-password', authenticate, validateRequest(changePasswordSchema), changePassword)
router.post('/2fa/setup', authenticate, setupTwoFactor)
router.post('/2fa/enable', authenticate, validateRequest(twoFactorCodeSchema), enableTwoFactor)
router.post('/2fa/disable', authenticate, twoFactorLimiter, validateRequest(twoFactorCodeSchema), disableTwoFactor)
router.get('/admin-check', authenticate, authorize(...ADMIN_ROLES), (req, res) => {
  res.json({ allowed: true })
})

export default router
