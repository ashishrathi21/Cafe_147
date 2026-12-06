import { Router } from 'express'
import {
  getDayClosings,
  getDaySummary,
  getExpenseCategories,
  getExpenses,
  patchExpense,
  postDayClosing,
  postExpense,
  postExpenseCategory,
} from '../controllers/finance.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { validateRequest } from '../middleware/validate-request.js'
import { createDayClosingSchema, createExpenseCategorySchema, createExpenseSchema, updateExpenseSchema } from '../validators/finance.validators.js'

const router = Router()

router.use(authenticate)
router.get('/expense-categories', getExpenseCategories)
router.post('/expense-categories', authorize('ADMIN'), validateRequest(createExpenseCategorySchema), postExpenseCategory)
router.get('/expenses', getExpenses)
router.post('/expenses', validateRequest(createExpenseSchema), postExpense)
router.patch('/expenses/:id', authorize('ADMIN'), validateRequest(updateExpenseSchema), patchExpense)
router.get('/summary', getDaySummary)
router.get('/closings', getDayClosings)
router.post('/closings', authorize('ADMIN'), validateRequest(createDayClosingSchema), postDayClosing)

export default router
