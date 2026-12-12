import { Router } from 'express'
import { deleteTableHandler, getTables, patchTable, postRegenerateTableCode, postTable } from '../controllers/tables.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { ADMIN_ROLES } from '../config/roles.js'
import { validateRequest } from '../middleware/validate-request.js'
import { createTableSchema, updateTableSchema } from '../validators/orders.validators.js'

const router = Router()

router.use(authenticate)
router.get('/', getTables)
router.post('/', authorize(...ADMIN_ROLES), validateRequest(createTableSchema), postTable)
router.patch('/:id', authorize(...ADMIN_ROLES), validateRequest(updateTableSchema), patchTable)
router.post('/:id/regenerate-code', authorize(...ADMIN_ROLES), postRegenerateTableCode)
router.delete('/:id', authorize(...ADMIN_ROLES), deleteTableHandler)

export default router
