import { Router } from 'express'
import {
  getBill,
  getBills,
  patchGroupTab,
  postBillItem,
  postBillItems,
  postCloseTab,
  postGroupTab,
  postPayment,
  postReversePayment,
  postVoidBill,
  putBillItemPayers,
  putBillPayers,
} from '../controllers/bills.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { validateRequest } from '../middleware/validate-request.js'
import {
  addBillItemSchema,
  addBillItemsSchema,
  assignBillItemPayersSchema,
  closeTabSchema,
  createTabSchema,
  recordPaymentSchema,
  reversePaymentSchema,
  setBillPayersSchema,
  updateTabSchema,
} from '../validators/bills.validators.js'

const router = Router()

router.use(authenticate)
router.get('/', getBills)
router.post('/', validateRequest(createTabSchema), postGroupTab)
router.get('/:id', getBill)
router.patch('/:id', validateRequest(updateTabSchema), patchGroupTab)
router.post('/:id/items/bulk', validateRequest(addBillItemsSchema), postBillItems)
router.post('/:id/items', validateRequest(addBillItemSchema), postBillItem)
router.put('/:id/items/:itemId/payer', validateRequest(assignBillItemPayersSchema), putBillItemPayers)
router.put('/:id/payers', validateRequest(setBillPayersSchema), putBillPayers)
router.post('/:id/payments', validateRequest(recordPaymentSchema), postPayment)
router.post('/:id/close', validateRequest(closeTabSchema), postCloseTab)
router.post('/payments/:paymentId/reverse', authorize('ADMIN'), validateRequest(reversePaymentSchema), postReversePayment)
router.post('/:id/void', authorize('ADMIN'), postVoidBill)

export default router
