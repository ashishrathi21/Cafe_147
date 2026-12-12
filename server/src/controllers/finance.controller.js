import {
  computeDaySummary,
  createDayClosing,
  createExpense,
  createExpenseCategory,
  listDayClosings,
  listExpenseCategories,
  listExpenses,
  reopenDayClosing,
  updateExpense,
  updateExpenseCategory,
} from '../services/finance.service.js'
import { asyncHandler } from '../utils/money.js'

export const getExpenseCategories = asyncHandler(async (_req, res) => {
  const categories = await listExpenseCategories()
  res.json({ categories })
})

export const postExpenseCategory = asyncHandler(async (req, res) => {
  const category = await createExpenseCategory(req.validatedBody.name, req.user.id)
  res.status(201).json({ category })
})

export const patchExpenseCategory = asyncHandler(async (req, res) => {
  const category = await updateExpenseCategory(req.params.id, req.validatedBody, req.user.id)
  res.json({ category })
})

export const getExpenses = asyncHandler(async (req, res) => {
  const expenses = await listExpenses({
    date: req.query.date,
    period: req.query.period,
    from: req.query.from,
    to: req.query.to,
  })
  res.json({ expenses })
})

export const postExpense = asyncHandler(async (req, res) => {
  const expense = await createExpense(req.validatedBody, req.user)
  res.status(201).json({ expense })
})

export const patchExpense = asyncHandler(async (req, res) => {
  const expense = await updateExpense(req.params.id, req.validatedBody, req.user.id)
  res.json({ expense })
})

export const getDaySummary = asyncHandler(async (req, res) => {
  const summary = await computeDaySummary(req.query.date)
  res.json({ summary })
})

export const getDayClosings = asyncHandler(async (_req, res) => {
  const closings = await listDayClosings()
  res.json({ closings })
})

export const postDayClosing = asyncHandler(async (req, res) => {
  const closing = await createDayClosing(req.validatedBody, req.user.id)
  res.status(201).json({ closing })
})

export const postReopenDayClosing = asyncHandler(async (req, res) => {
  const closing = await reopenDayClosing(req.params.id, req.validatedBody, req.user.id)
  res.json({ closing })
})
