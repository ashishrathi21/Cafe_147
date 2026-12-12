import { Router } from 'express'
import {
  getPackages,
  getPricingRules,
  getResources,
  getResourceHistoryHandler,
  getSessions,
  deleteResourceHandler,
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
  postSessionPlayer,
  postSwitchGame,
  putPricingRule,
} from '../controllers/gaming.controller.js'
import { authenticate, authorize } from '../middleware/authenticate.js'
import { ADMIN_ROLES } from '../config/roles.js'
import { validateParams, validateRequest } from '../middleware/validate-request.js'
import { attachOrderSchema } from '../validators/orders.validators.js'
import {
  addSessionPlayerSchema,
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
router.post('/resources', authorize(...ADMIN_ROLES), validateRequest(createResourceSchema), postResource)
router.patch('/resources/:id', authorize(...ADMIN_ROLES), validateRequest(updateResourceSchema), patchResource)
router.delete('/resources/:id', authorize(...ADMIN_ROLES), validateParams(resourceIdParamSchema), deleteResourceHandler)
router.get('/resources/:id/history', validateParams(resourceIdParamSchema), getResourceHistoryHandler)
router.post('/resources/:id/reservations', validateParams(resourceIdParamSchema), validateRequest(createReservationSchema), postResourceReservation)
router.post('/reservations/:reservationId/cancel', validateParams(reservationIdParamSchema), postCancelReservation)
router.post('/resources/:id/maintenance', validateParams(resourceIdParamSchema), validateRequest(resourceMaintenanceSchema), postResourceMaintenance)
router.post('/resources/:id/maintenance/restore', authorize(...ADMIN_ROLES), validateParams(resourceIdParamSchema), postRestoreResource)

router.get('/packages', getPackages)
router.patch('/packages/:id', authorize(...ADMIN_ROLES), validateRequest(updatePackageSchema), patchPackage)

router.get('/pricing-rules', getPricingRules)
router.put('/pricing-rules/:gameType', authorize(...ADMIN_ROLES), validateParams(gameTypeParamSchema), validateRequest(updatePricingRuleSchema), putPricingRule)

router.get('/sessions', getSessions)
router.post('/sessions', validateRequest(startSessionSchema), postSession)
router.post('/sessions/:id/switch-game', validateRequest(switchGameSchema), postSwitchGame)
router.post('/sessions/:id/extra-charge', validateRequest(sessionExtraChargeSchema), postSessionExtraCharge)
router.post('/sessions/:id/players', validateRequest(addSessionPlayerSchema), postSessionPlayer)
router.post('/sessions/:id/attach-tab', validateRequest(attachOrderSchema), postAttachSessionTab)
router.post('/sessions/:id/end', validateRequest(endSessionSchema), postEndSession)
router.post('/sessions/:id/cancel', validateRequest(cancelSessionSchema), postCancelSession)

export default router
