import { Router } from 'express'
import { getSettings, putSettings } from '../controllers/settings.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { ADMIN_ROLES } from '../config/roles.js'
import { validateRequest } from '../middleware/validate-request.js'
import { updateSettingsSchema } from '../validators/settings.validators.js'

const router = Router()

router.use(authenticate, authorize(...ADMIN_ROLES))
router.get('/', getSettings)
router.put('/', validateRequest(updateSettingsSchema), putSettings)

export default router
