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
import { ADMIN_ROLES } from '../config/roles.js'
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
router.post('/expense-categories', authorize(...ADMIN_ROLES), validateRequest(createExpenseCategorySchema), postExpenseCategory)
router.patch('/expense-categories/:id', authorize(...ADMIN_ROLES), validateRequest(updateExpenseCategorySchema), patchExpenseCategory)
router.get('/expenses', getExpenses)
router.post('/expenses', validateRequest(createExpenseSchema), postExpense)
router.patch('/expenses/:id', authorize(...ADMIN_ROLES), validateRequest(updateExpenseSchema), patchExpense)
router.get('/summary', getDaySummary)
router.get('/closings', getDayClosings)
router.post('/closings', authorize(...ADMIN_ROLES), validateRequest(createDayClosingSchema), postDayClosing)
router.post('/closings/:id/reopen', authorize(...ADMIN_ROLES), validateRequest(reopenDayClosingSchema), postReopenDayClosing)

export default router
