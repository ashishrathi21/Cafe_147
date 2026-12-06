import { env } from '../config/env.js'

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS'])

export function requireSameOrigin(req, res, next) {
  if (safeMethods.has(req.method)) {
    return next()
  }

  const origin = req.get('origin')
  if (origin !== env.CLIENT_ORIGIN) {
    return res.status(403).json({ error: 'Request origin is not allowed' })
  }

  return next()
}
