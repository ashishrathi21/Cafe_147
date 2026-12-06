import { Router } from 'express'
import { getCategories, getProducts, patchProduct, postCategory, postProduct } from '../controllers/catalog.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { validateRequest } from '../middleware/validate-request.js'
import { createCategorySchema, createProductSchema, updateProductSchema } from '../validators/catalog.validators.js'

const router = Router()

router.use(authenticate)
router.get('/categories', getCategories)
router.post('/categories', authorize('ADMIN'), validateRequest(createCategorySchema), postCategory)
router.get('/products', getProducts)
router.post('/products', authorize('ADMIN'), validateRequest(createProductSchema), postProduct)
router.patch('/products/:id', authorize('ADMIN'), validateRequest(updateProductSchema), patchProduct)

export default router
