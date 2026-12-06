import { Router } from 'express'
import { getPricingRules, getSessions, postCancelSession, postEndSession, postSession, putPricingRule } from '../controllers/gaming.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { validateParams, validateRequest } from '../middleware/validate-request.js'
import { cancelSessionSchema, endSessionSchema, gameTypeParamSchema, startSessionSchema, updatePricingRuleSchema } from '../validators/gaming.validators.js'

const router = Router()

router.use(authenticate)
router.get('/pricing-rules', getPricingRules)
router.put('/pricing-rules/:gameType', authorize('ADMIN'), validateParams(gameTypeParamSchema), validateRequest(updatePricingRuleSchema), putPricingRule)
router.get('/sessions', getSessions)
router.post('/sessions', validateRequest(startSessionSchema), postSession)
router.post('/sessions/:id/end', validateRequest(endSessionSchema), postEndSession)
router.post('/sessions/:id/cancel', validateRequest(cancelSessionSchema), postCancelSession)

export default router
