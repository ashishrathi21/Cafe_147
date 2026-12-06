import { env } from '../config/env.js'
import { findActiveUser } from '../services/auth.service.js'
import { verifyAuthToken } from '../utils/jwt.js'

export async function authenticate(req, res, next) {
  try {
    const token = req.cookies[env.COOKIE_NAME]

    if (!token) {
      return res.status(401).json({ error: 'Authentication required' })
    }

    const claims = verifyAuthToken(token)
    req.user = await findActiveUser(claims.sub)
    return next()
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Authentication required' })
    }
    return next(error)
  }
}

export function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to perform this action' })
    }

    return next()
  }
}
