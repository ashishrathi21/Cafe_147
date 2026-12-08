import { Router } from 'express'
import { getTables, patchTable, postRegenerateTableCode, postTable } from '../controllers/tables.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { validateRequest } from '../middleware/validate-request.js'
import { createTableSchema, updateTableSchema } from '../validators/orders.validators.js'

const router = Router()

router.use(authenticate)
router.get('/', getTables)
router.post('/', authorize('ADMIN'), validateRequest(createTableSchema), postTable)
router.patch('/:id', authorize('ADMIN'), validateRequest(updateTableSchema), patchTable)
router.post('/:id/regenerate-code', authorize('ADMIN'), postRegenerateTableCode)

export default router
