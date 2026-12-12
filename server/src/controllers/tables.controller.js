import { createTable, deleteTable, listTables, regenerateTableCode, updateTable } from '../services/tables.service.js'
import { asyncHandler } from '../utils/money.js'

export const getTables = asyncHandler(async (_req, res) => {
  const tables = await listTables()
  res.json({ tables })
})

export const postTable = asyncHandler(async (req, res) => {
  const table = await createTable(req.validatedBody, req.user.id)
  res.status(201).json({ table })
})

export const patchTable = asyncHandler(async (req, res) => {
  const table = await updateTable(req.params.id, req.validatedBody, req.user.id)
  res.json({ table })
})

export const postRegenerateTableCode = asyncHandler(async (req, res) => {
  const table = await regenerateTableCode(req.params.id, req.user.id)
  res.json({ table })
})

export const deleteTableHandler = asyncHandler(async (req, res) => {
  const table = await deleteTable(req.params.id, req.user.id)
  res.json({ table })
})
