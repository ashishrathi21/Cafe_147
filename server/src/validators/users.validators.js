import { z } from 'zod'
import { ROLES, ROLE_VALUES } from '../config/roles.js'

export const createUserSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  role: z.enum(ROLE_VALUES).default(ROLES.FRONT_DESK),
})

export const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  role: z.enum(ROLE_VALUES).optional(),
  isActive: z.boolean().optional(),
})

export const resetPasswordSchema = z.object({
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
  clearTwoFactor: z.boolean().optional().default(false),
})
