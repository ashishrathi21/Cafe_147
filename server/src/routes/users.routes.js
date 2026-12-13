import { Router } from 'express'
import { getUsers, patchUser, postUser, postUserPasswordReset } from '../controllers/users.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { ADMIN_ROLES } from '../config/roles.js'
import { validateRequest } from '../middleware/validate-request.js'
import { createUserSchema, resetPasswordSchema, updateUserSchema } from '../validators/users.validators.js'

const router = Router()

router.use(authenticate, authorize(...ADMIN_ROLES))
router.get('/', getUsers)
router.post('/', validateRequest(createUserSchema), postUser)
router.patch('/:id', validateRequest(updateUserSchema), patchUser)
router.post('/:id/reset-password', validateRequest(resetPasswordSchema), postUserPasswordReset)

export default router
