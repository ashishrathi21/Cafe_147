import { Router } from 'express'
import {
  getCategories,
  getProducts,
  patchCategory,
  patchProduct,
  postCategory,
  postProduct,
  removeCategory,
  removeProduct,
} from '../controllers/catalog.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { ADMIN_ROLES } from '../config/roles.js'
import { validateRequest } from '../middleware/validate-request.js'
import {
  createCategorySchema,
  createProductSchema,
  updateCategorySchema,
  updateProductSchema,
} from '../validators/catalog.validators.js'

const router = Router()

router.use(authenticate)
router.get('/categories', getCategories)
router.post('/categories', authorize(...ADMIN_ROLES), validateRequest(createCategorySchema), postCategory)
router.patch('/categories/:id', authorize(...ADMIN_ROLES), validateRequest(updateCategorySchema), patchCategory)
router.delete('/categories/:id', authorize(...ADMIN_ROLES), removeCategory)

router.get('/products', getProducts)
router.post('/products', authorize(...ADMIN_ROLES), validateRequest(createProductSchema), postProduct)
router.patch('/products/:id', authorize(...ADMIN_ROLES), validateRequest(updateProductSchema), patchProduct)
router.delete('/products/:id', authorize(...ADMIN_ROLES), removeProduct)

export default router
