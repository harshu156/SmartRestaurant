import { Router } from 'express';
import {
  cancelOrderSchema,
  handleCancelOrder,
  handleGetOrderBill,
  handleGetOrderById,
  handleListKitchenOrders,
  handleListOrders,
  handleUpdateOrderStatus,
  updateOrderStatusSchema,
} from '../controllers/staffOrderController.js';
import { requireAnyPermission, requireAuth, requirePermission } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import { validateRequest } from '../middleware/validate.js';

const router = Router();

router.use(requireAuth);

router.get('/', requireAnyPermission('orders:read', 'kitchen:view', 'waiter:view'), handleListOrders);
router.get('/kitchen', requireAnyPermission('kitchen:view', 'orders:read'), handleListKitchenOrders);
router.get('/:id', requireAnyPermission('orders:read', 'kitchen:view', 'waiter:view'), handleGetOrderById);
router.get('/:id/bill', requireAnyPermission('orders:read', 'payments:read'), handleGetOrderBill);
router.patch(
  '/:id/status',
  requireCsrf,
  requireAnyPermission('orders:update', 'kitchen:update', 'waiter:update'),
  validateRequest({ body: updateOrderStatusSchema }),
  handleUpdateOrderStatus
);
router.post(
  '/:id/cancel',
  requireCsrf,
  requirePermission('orders:cancel'),
  validateRequest({ body: cancelOrderSchema }),
  handleCancelOrder
);

export default router;
