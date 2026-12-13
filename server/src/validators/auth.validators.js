import { z } from 'zod'

export const loginSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128),
}).strict()

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
}).strict()

export const verifyTwoFactorSchema = z.object({
  challengeToken: z.string().min(1),
  code: z.string().trim().min(1).max(32),
}).strict()

export const twoFactorCodeSchema = z.object({
  code: z.string().trim().min(1).max(32),
}).strict()
