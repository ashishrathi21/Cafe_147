import { Router } from 'express'
import {
  getPackages,
  getPricingRules,
  getResources,
  getResourceHistoryHandler,
  getSessions,
  postCancelReservation,
  postResourceMaintenance,
  postResourceReservation,
  postRestoreResource,
  patchPackage,
  patchResource,
  postAttachSessionTab,
  postCancelSession,
  postEndSession,
  postResource,
  postSession,
  postSessionExtraCharge,
  postSwitchGame,
  putPricingRule,
} from '../controllers/gaming.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { validateParams, validateRequest } from '../middleware/validate-request.js'
import { attachOrderSchema } from '../validators/orders.validators.js'
import {
  cancelSessionSchema,
  createReservationSchema,
  createResourceSchema,
  endSessionSchema,
  gameTypeParamSchema,
  reservationIdParamSchema,
  resourceIdParamSchema,
  resourceMaintenanceSchema,
  sessionExtraChargeSchema,
  startSessionSchema,
  switchGameSchema,
  updatePackageSchema,
  updatePricingRuleSchema,
  updateResourceSchema,
} from '../validators/gaming.validators.js'

const router = Router()

router.use(authenticate)
router.get('/resources', getResources)
router.post('/resources', authorize('ADMIN'), validateRequest(createResourceSchema), postResource)
router.patch('/resources/:id', authorize('ADMIN'), validateRequest(updateResourceSchema), patchResource)
router.get('/resources/:id/history', validateParams(resourceIdParamSchema), getResourceHistoryHandler)
router.post('/resources/:id/reservations', validateParams(resourceIdParamSchema), validateRequest(createReservationSchema), postResourceReservation)
router.post('/reservations/:reservationId/cancel', validateParams(reservationIdParamSchema), postCancelReservation)
router.post('/resources/:id/maintenance', validateParams(resourceIdParamSchema), validateRequest(resourceMaintenanceSchema), postResourceMaintenance)
router.post('/resources/:id/maintenance/restore', authorize('ADMIN'), validateParams(resourceIdParamSchema), postRestoreResource)

router.get('/packages', getPackages)
router.patch('/packages/:id', authorize('ADMIN'), validateRequest(updatePackageSchema), patchPackage)

router.get('/pricing-rules', getPricingRules)
router.put('/pricing-rules/:gameType', authorize('ADMIN'), validateParams(gameTypeParamSchema), validateRequest(updatePricingRuleSchema), putPricingRule)

router.get('/sessions', getSessions)
router.post('/sessions', validateRequest(startSessionSchema), postSession)
router.post('/sessions/:id/switch-game', validateRequest(switchGameSchema), postSwitchGame)
router.post('/sessions/:id/extra-charge', validateRequest(sessionExtraChargeSchema), postSessionExtraCharge)
router.post('/sessions/:id/attach-tab', validateRequest(attachOrderSchema), postAttachSessionTab)
router.post('/sessions/:id/end', validateRequest(endSessionSchema), postEndSession)
router.post('/sessions/:id/cancel', validateRequest(cancelSessionSchema), postCancelSession)

export default router
