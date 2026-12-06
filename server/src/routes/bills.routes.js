import { Router } from 'express'
import { getBill, getBills, postBillItem, postBillItems, postPayment, postReversePayment, postVoidBill, putBillItemPayers, putBillPayers } from '../controllers/bills.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { validateRequest } from '../middleware/validate-request.js'
import { addBillItemSchema, addBillItemsSchema, assignBillItemPayersSchema, recordPaymentSchema, reversePaymentSchema, setBillPayersSchema } from '../validators/bills.validators.js'

const router = Router()

router.use(authenticate)
router.get('/', getBills)
router.get('/:id', getBill)
router.post('/:id/items/bulk', validateRequest(addBillItemsSchema), postBillItems)
router.post('/:id/items', validateRequest(addBillItemSchema), postBillItem)
router.put('/:id/items/:itemId/payer', validateRequest(assignBillItemPayersSchema), putBillItemPayers)
router.put('/:id/payers', validateRequest(setBillPayersSchema), putBillPayers)
router.post('/:id/payments', validateRequest(recordPaymentSchema), postPayment)
router.post('/payments/:paymentId/reverse', authorize('ADMIN'), validateRequest(reversePaymentSchema), postReversePayment)
router.post('/:id/void', authorize('ADMIN'), postVoidBill)

export default router
