import { Router } from 'express';
import {
  createRazorpayOrderSchema,
  handleCreateRazorpayOrder,
  handleListPayments,
  handleRefundPayment,
  handleVerifyCashPayment,
  handleVerifyRazorpayPayment,
  refundSchema,
  verifyRazorpaySchema,
} from '../controllers/paymentController.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import { publicOrderRateLimiter } from '../middleware/rateLimit.js';
import { validateRequest } from '../middleware/validate.js';

const router = Router();

// Customer Razorpay endpoints (authenticated via verified QR token + signature)
router.post(
  '/razorpay/create-order',
  publicOrderRateLimiter,
  validateRequest({ body: createRazorpayOrderSchema }),
  handleCreateRazorpayOrder
);
router.post(
  '/razorpay/verify',
  publicOrderRateLimiter,
  validateRequest({ body: verifyRazorpaySchema }),
  handleVerifyRazorpayPayment
);

// Staff payment operations
router.get('/', requireAuth, requirePermission('payments:read'), handleListPayments);
router.post(
  '/:id/verify-cash',
  requireAuth,
  requireCsrf,
  requirePermission('payments:verify'),
  handleVerifyCashPayment
);
router.post(
  '/:id/refund',
  requireAuth,
  requireCsrf,
  requirePermission('payments:refund'),
  validateRequest({ body: refundSchema }),
  handleRefundPayment
);

export default router;
