import bcrypt from 'bcryptjs'
import { prisma } from '../config/database.js'
import { ROLES } from '../config/roles.js'
import { HttpError } from '../utils/http-error.js'

const userSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  createdAt: true,
}

function assertCanAssignRole(actor, role) {
  if (role === ROLES.OWNER && actor.role !== ROLES.OWNER) {
    throw new HttpError(403, 'Only an owner can grant the owner role')
  }
}

export async function listUsers() {
  return prisma.user.findMany({
    select: userSelect,
    orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
  })
}

export async function createUser(data, actor) {
  const existing = await prisma.user.findUnique({ where: { email: data.email } })
  if (existing) {
    throw new HttpError(409, 'A staff account with this email already exists')
  }

  assertCanAssignRole(actor, data.role)

  return prisma.user.create({
    data: {
      name: data.name,
      email: data.email,
      passwordHash: await bcrypt.hash(data.password, 12),
      role: data.role,
    },
    select: userSelect,
  })
}

export async function updateUser(id, data, actor) {
  if (id === actor.id && data.isActive === false) {
    throw new HttpError(400, 'You cannot deactivate your own account')
  }

  if (data.role && data.role !== actor.role) {
    if (id === actor.id) {
      throw new HttpError(400, 'You cannot change your own role')
    }
    assertCanAssignRole(actor, data.role)
  }

  return prisma.user.update({
    where: { id },
    data,
    select: userSelect,
  })
}

export async function resetUserPassword(id, { newPassword, clearTwoFactor }, actor) {
  const target = await prisma.user.findUnique({ where: { id } })

  if (!target) {
    throw new HttpError(404, 'Team member not found')
  }

  if (target.role === ROLES.OWNER && actor.role !== ROLES.OWNER) {
    throw new HttpError(403, "Only an owner can reset an owner's password")
  }

  return prisma.user.update({
    where: { id },
    data: {
      passwordHash: await bcrypt.hash(newPassword, 12),
      ...(clearTwoFactor
        ? { twoFactorEnabled: false, twoFactorSecret: null, twoFactorRecoveryCodes: [] }
        : {}),
    },
    select: userSelect,
  })
}
