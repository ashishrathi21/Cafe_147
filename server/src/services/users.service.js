import bcrypt from 'bcryptjs'
import { prisma } from '../config/database.js'
import { HttpError } from '../utils/http-error.js'

const userSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  createdAt: true,
}

export async function listUsers() {
  return prisma.user.findMany({
    select: userSelect,
    orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
  })
}

export async function createUser(data) {
  const existing = await prisma.user.findUnique({ where: { email: data.email } })
  if (existing) {
    throw new HttpError(409, 'A staff account with this email already exists')
  }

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

export async function updateUser(id, data, actorId) {
  if (id === actorId && data.isActive === false) {
    throw new HttpError(400, 'You cannot deactivate your own account')
  }

  return prisma.user.update({
    where: { id },
    data,
    select: userSelect,
  })
}
