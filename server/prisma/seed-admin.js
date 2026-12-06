import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  const { BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_PASSWORD } = process.env
  if (!BOOTSTRAP_ADMIN_NAME || !BOOTSTRAP_ADMIN_EMAIL || !BOOTSTRAP_ADMIN_PASSWORD) {
    throw new Error('Set BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL, and BOOTSTRAP_ADMIN_PASSWORD in server/.env')
  }
  if (BOOTSTRAP_ADMIN_PASSWORD.length < 12) {
    throw new Error('BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters')
  }

  const email = BOOTSTRAP_ADMIN_EMAIL.trim().toLowerCase()
  const existing = await prisma.user.findUnique({ where: { email } })
  if (existing) {
    throw new Error(`A user with ${email} already exists; bootstrap will not alter existing accounts`)
  }

  await prisma.user.create({
    data: {
      name: BOOTSTRAP_ADMIN_NAME.trim(),
      email,
      passwordHash: await bcrypt.hash(BOOTSTRAP_ADMIN_PASSWORD, 12),
      role: 'ADMIN',
    },
  })
  console.log(`Created initial administrator: ${email}`)
}

main()
  .catch((error) => {
    console.error('Admin bootstrap failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
