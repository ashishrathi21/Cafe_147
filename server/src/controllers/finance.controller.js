import {
  computeDaySummary,
  createDayClosing,
  createExpense,
  createExpenseCategory,
  listDayClosings,
  listExpenseCategories,
  listExpenses,
  updateExpense,
} from '../services/finance.service.js'
import { asyncHandler } from '../utils/money.js'

export const getExpenseCategories = asyncHandler(async (req, res) => {
  const categories = await listExpenseCategories()
  res.json({ categories })
})

export const postExpenseCategory = asyncHandler(async (req, res) => {
  const category = await createExpenseCategory(req.validatedBody.name)
  res.status(201).json({ category })
})

export const getExpenses = asyncHandler(async (req, res) => {
  const expenses = await listExpenses({ date: req.query.date, period: req.query.period })
  res.json({ expenses })
})

export const postExpense = asyncHandler(async (req, res) => {
  const expense = await createExpense(req.validatedBody, req.user.id)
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

export const getDayClosings = asyncHandler(async (req, res) => {
  const closings = await listDayClosings()
  res.json({ closings })
})

export const postDayClosing = asyncHandler(async (req, res) => {
  const closing = await createDayClosing(req.validatedBody, req.user.id)
  res.status(201).json({ closing })
})
