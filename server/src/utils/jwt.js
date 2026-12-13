import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'

export function signAuthToken(user) {
  return jwt.sign(
    { role: user.role },
    env.JWT_SECRET,
    { subject: user.id, expiresIn: env.JWT_EXPIRES_IN, algorithm: 'HS256' },
  )
}

export function verifyAuthToken(token) {
  return jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] })
}

// Short-lived token issued after a correct password but before the 2FA code,
// so the login screen can finish the second step without re-sending credentials.
export function signTwoFactorChallenge(userId) {
  return jwt.sign({ purpose: '2fa' }, env.JWT_SECRET, {
    subject: userId,
    expiresIn: '5m',
    algorithm: 'HS256',
  })
}

export function verifyTwoFactorChallenge(token) {
  const claims = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] })
  if (claims.purpose !== '2fa') {
    throw new jwt.JsonWebTokenError('Invalid two-factor challenge')
  }
  return claims
}
