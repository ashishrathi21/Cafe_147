import bcrypt from 'bcryptjs'
import crypto from 'node:crypto'
import { prisma } from '../config/database.js'
import { HttpError } from '../utils/http-error.js'
import { base32Encode, buildOtpAuthUrl, generateTotpSecret, verifyTotp } from '../utils/totp.js'

const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  twoFactorEnabled: true,
}

const RECOVERY_CODE_COUNT = 8

function toPublicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    twoFactorEnabled: user.twoFactorEnabled,
  }
}

function hashRecoveryCode(code) {
  return crypto.createHash('sha256').update(String(code).toUpperCase()).digest('hex')
}

function generateRecoveryCodes() {
  const codes = []
  for (let index = 0; index < RECOVERY_CODE_COUNT; index += 1) {
    const raw = base32Encode(crypto.randomBytes(6)).slice(0, 10)
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5)}`)
  }
  return codes
}

export async function authenticateUser(email, password) {
  const user = await prisma.user.findUnique({ where: { email } })

  if (!user || !user.isActive || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new HttpError(401, 'Invalid email or password')
  }

  return toPublicUser(user)
}

export async function findActiveUser(userId) {
  const user = await prisma.user.findFirst({
    where: { id: userId, isActive: true },
    select: publicUserSelect,
  })

  if (!user) {
    throw new HttpError(401, 'Your session is no longer valid')
  }

  return user
}

export async function changePassword(userId, currentPassword, newPassword) {
  const user = await prisma.user.findFirst({ where: { id: userId, isActive: true } })

  if (!user) {
    throw new HttpError(401, 'Your session is no longer valid')
  }

  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new HttpError(400, 'Your current password is incorrect')
  }

  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: await bcrypt.hash(newPassword, 12) },
  })

  return toPublicUser(user)
}

// A TOTP code is always accepted. A recovery code is accepted once and then
// consumed, so a lost phone does not lock staff out of the workspace.
export async function consumeTwoFactorCode(userId, code) {
  const user = await prisma.user.findFirst({ where: { id: userId, isActive: true } })

  if (!user || !user.twoFactorEnabled || !user.twoFactorSecret) {
    return false
  }

  const submitted = String(code ?? '').trim()
  if (verifyTotp(user.twoFactorSecret, submitted)) {
    return true
  }

  const recoveryCodes = user.twoFactorRecoveryCodes || []
  const recoveryHash = hashRecoveryCode(submitted)
  if (recoveryCodes.includes(recoveryHash)) {
    await prisma.user.update({
      where: { id: userId },
      data: { twoFactorRecoveryCodes: recoveryCodes.filter((hash) => hash !== recoveryHash) },
    })
    return true
  }

  return false
}

export async function beginTwoFactorSetup(userId) {
  const user = await prisma.user.findUnique({ where: { id: userId } })

  if (!user || !user.isActive) {
    throw new HttpError(401, 'Your session is no longer valid')
  }

  if (user.twoFactorEnabled) {
    throw new HttpError(400, 'Two-factor authentication is already enabled')
  }

  const secret = generateTotpSecret()
  await prisma.user.update({ where: { id: userId }, data: { twoFactorSecret: secret } })

  return {
    secret,
    otpauthUrl: buildOtpAuthUrl({ secret, label: user.email }),
  }
}

export async function enableTwoFactor(userId, code) {
  const user = await prisma.user.findUnique({ where: { id: userId } })

  if (!user || !user.twoFactorSecret) {
    throw new HttpError(400, 'Start two-factor setup before enabling it')
  }

  if (user.twoFactorEnabled) {
    throw new HttpError(400, 'Two-factor authentication is already enabled')
  }

  if (!verifyTotp(user.twoFactorSecret, String(code ?? '').trim())) {
    throw new HttpError(401, 'That authentication code is not valid')
  }

  const recoveryCodes = generateRecoveryCodes()
  await prisma.user.update({
    where: { id: userId },
    data: {
      twoFactorEnabled: true,
      twoFactorRecoveryCodes: recoveryCodes.map(hashRecoveryCode),
    },
  })

  return { recoveryCodes }
}

export async function disableTwoFactor(userId, code) {
  const user = await prisma.user.findUnique({ where: { id: userId } })

  if (!user || !user.twoFactorEnabled) {
    throw new HttpError(400, 'Two-factor authentication is not enabled')
  }

  if (!(await consumeTwoFactorCode(userId, code))) {
    throw new HttpError(401, 'That authentication code is not valid')
  }

  await prisma.user.update({
    where: { id: userId },
    data: { twoFactorEnabled: false, twoFactorSecret: null, twoFactorRecoveryCodes: [] },
  })
}
