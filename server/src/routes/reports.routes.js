import { Router } from 'express'
import { downloadReport, getAuditLogs, getLedger } from '../controllers/reports.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { ADMIN_ROLES } from '../config/roles.js'

const router = Router()

router.use(authenticate, authorize(...ADMIN_ROLES))
router.get('/ledger', getLedger)
router.get('/audit-logs', getAuditLogs)
router.get('/:category/export', downloadReport)

export default router
