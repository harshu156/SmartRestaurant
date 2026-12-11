import { Router } from 'express';
import {
  createTableSchema,
  handleCreateTable,
  handleGetTableQr,
  handleListTables,
  handleRegenerateTableQr,
  handleUpdateTable,
  updateTableSchema,
} from '../controllers/tableController.js';
import { requireAnyPermission, requireAuth, requirePermission } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import { validateRequest } from '../middleware/validate.js';

const router = Router();

router.use(requireAuth);

router.get('/', requireAnyPermission('tables:manage', 'qr:manage', 'waiter:view', 'orders:read'), handleListTables);
router.post(
  '/',
  requireCsrf,
  requirePermission('tables:manage'),
  validateRequest({ body: createTableSchema }),
  handleCreateTable
);
router.patch(
  '/:id',
  requireCsrf,
  requireAnyPermission('tables:manage', 'waiter:update'),
  validateRequest({ body: updateTableSchema }),
  handleUpdateTable
);
router.get('/:id/qr', requireAnyPermission('tables:manage', 'qr:manage'), handleGetTableQr);
router.post(
  '/:id/qr/regenerate',
  requireCsrf,
  requirePermission('qr:manage'),
  handleRegenerateTableQr
);

export default router;
