import { Router } from 'express'
import { getOrders, patchOrderStatus, postAttachOrderToBill, postCounterOrder } from '../controllers/orders.controller.js'
import { authenticate } from '../middleware/authenticate.js'
import { validateRequest } from '../middleware/validate-request.js'
import { attachOrderToBillSchema, createOrderSchema, updateOrderStatusSchema } from '../validators/orders.validators.js'

const router = Router()

router.use(authenticate)
router.get('/', getOrders)
router.post('/', validateRequest(createOrderSchema), postCounterOrder)
router.post('/:id/attach-to-bill', validateRequest(attachOrderToBillSchema), postAttachOrderToBill)
router.patch('/:id/status', validateRequest(updateOrderStatusSchema), patchOrderStatus)

export default router
