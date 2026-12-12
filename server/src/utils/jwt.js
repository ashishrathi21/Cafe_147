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
