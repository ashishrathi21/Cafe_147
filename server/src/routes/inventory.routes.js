import { Router } from 'express'
import { getInventoryMovements, postInventoryAdjustment } from '../controllers/catalog.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { validateRequest } from '../middleware/validate-request.js'
import { stockAdjustmentSchema } from '../validators/catalog.validators.js'

const router = Router()

router.use(authenticate)
router.get('/movements', getInventoryMovements)
router.post('/adjust', authorize('ADMIN', 'STAFF'), validateRequest(stockAdjustmentSchema), postInventoryAdjustment)

export default router
