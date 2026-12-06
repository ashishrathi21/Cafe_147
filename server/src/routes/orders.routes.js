import { Router } from 'express'
import { getOrders, patchOrderStatus, postCounterOrder } from '../controllers/orders.controller.js'
import { authenticate } from '../middleware/authenticate.js'
import { validateRequest } from '../middleware/validate-request.js'
import { createOrderSchema, updateOrderStatusSchema } from '../validators/orders.validators.js'

const router = Router()

router.use(authenticate)
router.get('/', getOrders)
router.post('/', validateRequest(createOrderSchema), postCounterOrder)
router.patch('/:id/status', validateRequest(updateOrderStatusSchema), patchOrderStatus)

export default router
