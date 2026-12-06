import { Router } from 'express'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { downloadReport, getLedger } from '../controllers/reports.controller.js'

const router = Router()
router.use(authenticate, authorize('ADMIN'))
router.get('/ledger', getLedger)
router.get('/:category/export', downloadReport)

export default router
