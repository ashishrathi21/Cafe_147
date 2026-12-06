import { env } from '../config/env.js'
import { authenticateUser } from '../services/auth.service.js'
import { signAuthToken } from '../utils/jwt.js'

const cookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
}

export async function login(req, res, next) {
  try {
    const user = await authenticateUser(req.validatedBody.email, req.validatedBody.password)
    res.cookie(env.COOKIE_NAME, signAuthToken(user), {
      ...cookieOptions,
    })
    return res.json({ user })
  } catch (error) {
    return next(error)
  }
}

export function currentUser(req, res) {
  return res.json({ user: req.user })
}

export function logout(req, res) {
  res.clearCookie(env.COOKIE_NAME, cookieOptions)
  return res.status(204).end()
}
