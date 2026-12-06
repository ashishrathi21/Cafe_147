import bcrypt from 'bcryptjs'
import { prisma } from '../config/database.js'
import { HttpError } from '../utils/http-error.js'

const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
}

export async function authenticateUser(email, password) {
  const user = await prisma.user.findUnique({ where: { email } })

  if (!user || !user.isActive || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new HttpError(401, 'Invalid email or password')
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
  }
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
