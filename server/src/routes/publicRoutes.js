import { Router } from 'express';
import {
  createWaiterCallSchema,
  handleCreateWaiterCall,
  handleGetCustomerOrderStatus,
  handleGetTableSession,
  handleListTableWaiterCalls,
  handlePlaceCustomerOrder,
  handleSubmitFeedback,
  placeCustomerOrderSchema,
  submitFeedbackSchema,
} from '../controllers/publicOrderController.js';
import { publicOrderRateLimiter } from '../middleware/rateLimit.js';
import { validateRequest } from '../middleware/validate.js';

const router = Router();

router.get('/table-session', handleGetTableSession);
router.post(
  '/orders',
  publicOrderRateLimiter,
  validateRequest({ body: placeCustomerOrderSchema }),
  handlePlaceCustomerOrder
);
router.get('/orders/:orderId', handleGetCustomerOrderStatus);
router.get('/waiter-calls', handleListTableWaiterCalls);
router.post(
  '/waiter-calls',
  publicOrderRateLimiter,
  validateRequest({ body: createWaiterCallSchema }),
  handleCreateWaiterCall
);
router.post(
  '/feedback',
  publicOrderRateLimiter,
  validateRequest({ body: submitFeedbackSchema }),
  handleSubmitFeedback
);

export default router;
