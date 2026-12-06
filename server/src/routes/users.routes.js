import { Router } from 'express'
import { getUsers, patchUser, postUser } from '../controllers/users.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { validateRequest } from '../middleware/validate-request.js'
import { createUserSchema, updateUserSchema } from '../validators/users.validators.js'

const router = Router()

router.use(authenticate, authorize('ADMIN'))
router.get('/', getUsers)
router.post('/', validateRequest(createUserSchema), postUser)
router.patch('/:id', validateRequest(updateUserSchema), patchUser)

export default router
