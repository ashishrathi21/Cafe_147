import { Router } from 'express'
import {
  getDayClosings,
  getDaySummary,
  getExpenseCategories,
  getExpenses,
  patchExpense,
  patchExpenseCategory,
  postDayClosing,
  postExpense,
  postExpenseCategory,
  postReopenDayClosing,
} from '../controllers/finance.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { validateRequest } from '../middleware/validate-request.js'
import {
  createDayClosingSchema,
  createExpenseCategorySchema,
  createExpenseSchema,
  reopenDayClosingSchema,
  updateExpenseCategorySchema,
  updateExpenseSchema,
} from '../validators/finance.validators.js'

const router = Router()

router.use(authenticate)
router.get('/expense-categories', getExpenseCategories)
router.post('/expense-categories', authorize('ADMIN'), validateRequest(createExpenseCategorySchema), postExpenseCategory)
router.patch('/expense-categories/:id', authorize('ADMIN'), validateRequest(updateExpenseCategorySchema), patchExpenseCategory)
router.get('/expenses', getExpenses)
router.post('/expenses', validateRequest(createExpenseSchema), postExpense)
router.patch('/expenses/:id', authorize('ADMIN'), validateRequest(updateExpenseSchema), patchExpense)
router.get('/summary', getDaySummary)
router.get('/closings', getDayClosings)
router.post('/closings', authorize('ADMIN'), validateRequest(createDayClosingSchema), postDayClosing)
router.post('/closings/:id/reopen', authorize('ADMIN'), validateRequest(reopenDayClosingSchema), postReopenDayClosing)

export default router
