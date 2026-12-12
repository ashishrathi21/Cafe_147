import { Router } from 'express'
import {
  getCategories,
  getCigarettes,
  getProducts,
  patchCategory,
  patchCigarette,
  patchProduct,
  postCategory,
  postCigarette,
  postProduct,
  removeCategory,
  removeCigarette,
  removeProduct,
} from '../controllers/catalog.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { ADMIN_ROLES } from '../config/roles.js'
import { validateRequest } from '../middleware/validate-request.js'
import {
  createCategorySchema,
  createCigaretteSchema,
  createProductSchema,
  updateCategorySchema,
  updateCigaretteSchema,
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

// Counter-only cigarette stock, managed separately from the menu.
router.get('/cigarettes', getCigarettes)
router.post('/cigarettes', authorize(...ADMIN_ROLES), validateRequest(createCigaretteSchema), postCigarette)
router.patch('/cigarettes/:id', authorize(...ADMIN_ROLES), validateRequest(updateCigaretteSchema), patchCigarette)
router.delete('/cigarettes/:id', authorize(...ADMIN_ROLES), removeCigarette)

export default router
