import { createUser, listUsers, resetUserPassword, updateUser } from '../services/users.service.js'
import { asyncHandler } from '../utils/money.js'

export const getUsers = asyncHandler(async (req, res) => {
  const users = await listUsers()
  res.json({ users })
})

export const postUser = asyncHandler(async (req, res) => {
  const user = await createUser(req.validatedBody, req.user)
  res.status(201).json({ user })
})

export const patchUser = asyncHandler(async (req, res) => {
  const user = await updateUser(req.params.id, req.validatedBody, req.user)
  res.json({ user })
})

export const postUserPasswordReset = asyncHandler(async (req, res) => {
  const user = await resetUserPassword(req.params.id, req.validatedBody, req.user)
  res.json({ user })
})
