import { Router } from 'express';
import {
  handleGetWaiterOverview,
  handleUpdateWaiterCall,
  updateWaiterCallSchema,
} from '../controllers/waiterController.js';
import { requireAnyPermission, requireAuth } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import { validateRequest } from '../middleware/validate.js';

const router = Router();

router.use(requireAuth);

router.get('/overview', requireAnyPermission('waiter:view', 'orders:read'), handleGetWaiterOverview);
router.patch(
  '/calls/:id',
  requireCsrf,
  requireAnyPermission('waiter:update', 'orders:update'),
  validateRequest({ body: updateWaiterCallSchema }),
  handleUpdateWaiterCall
);

export default router;
