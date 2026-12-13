import { env } from '../config/env.js'
import {
  authenticateUser,
  beginTwoFactorSetup,
  changePassword as changePasswordService,
  consumeTwoFactorCode,
  disableTwoFactor as disableTwoFactorService,
  enableTwoFactor as enableTwoFactorService,
  findActiveUser,
} from '../services/auth.service.js'
import { HttpError } from '../utils/http-error.js'
import { signAuthToken, signTwoFactorChallenge, verifyTwoFactorChallenge } from '../utils/jwt.js'

const cookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
}

function setSessionCookie(res, user) {
  res.cookie(env.COOKIE_NAME, signAuthToken(user), cookieOptions)
}

export async function login(req, res, next) {
  try {
    const user = await authenticateUser(req.validatedBody.email, req.validatedBody.password)

    // Accounts with 2FA get a short-lived challenge instead of a session; the
    // login screen then posts the authenticator code to complete sign-in.
    if (user.twoFactorEnabled) {
      return res.json({
        twoFactorRequired: true,
        challengeToken: signTwoFactorChallenge(user.id),
      })
    }

    setSessionCookie(res, user)
    return res.json({ user })
  } catch (error) {
    return next(error)
  }
}

export async function verifyTwoFactorLogin(req, res, next) {
  try {
    const claims = verifyTwoFactorChallenge(req.validatedBody.challengeToken)
    const user = await findActiveUser(claims.sub)

    if (!user.twoFactorEnabled) {
      throw new HttpError(400, 'Two-factor authentication is not enabled for this account')
    }

    if (!(await consumeTwoFactorCode(user.id, req.validatedBody.code))) {
      throw new HttpError(401, 'That authentication code is not valid')
    }

    setSessionCookie(res, user)
    return res.json({ user })
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return next(new HttpError(401, 'Your verification step expired. Please sign in again.'))
    }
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

export async function changePassword(req, res, next) {
  try {
    const user = await changePasswordService(
      req.user.id,
      req.validatedBody.currentPassword,
      req.validatedBody.newPassword,
    )
    return res.json({ user })
  } catch (error) {
    return next(error)
  }
}

export async function setupTwoFactor(req, res, next) {
  try {
    const result = await beginTwoFactorSetup(req.user.id)
    return res.json(result)
  } catch (error) {
    return next(error)
  }
}

export async function enableTwoFactor(req, res, next) {
  try {
    const result = await enableTwoFactorService(req.user.id, req.validatedBody.code)
    return res.json(result)
  } catch (error) {
    return next(error)
  }
}

export async function disableTwoFactor(req, res, next) {
  try {
    await disableTwoFactorService(req.user.id, req.validatedBody.code)
    return res.json({ ok: true })
  } catch (error) {
    return next(error)
  }
}
