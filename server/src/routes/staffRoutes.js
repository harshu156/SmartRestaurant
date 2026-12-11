import { Router } from 'express';
import {
  createStaffSchema,
  handleCreateStaff,
  handleGetStaffMeta,
  handleListStaff,
  handleResetStaffPassword,
  handleSetStaffPermissions,
  handleUpdateStaff,
  resetStaffPasswordSchema,
  setStaffPermissionsSchema,
  updateStaffSchema,
} from '../controllers/staffController.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import { validateRequest } from '../middleware/validate.js';

const router = Router();

router.use(requireAuth, requirePermission('staff:manage'));

router.get('/meta', handleGetStaffMeta);
router.get('/', handleListStaff);
router.post('/', requireCsrf, validateRequest({ body: createStaffSchema }), handleCreateStaff);
router.patch('/:id', requireCsrf, validateRequest({ body: updateStaffSchema }), handleUpdateStaff);
router.put(
  '/:id/permissions',
  requireCsrf,
  validateRequest({ body: setStaffPermissionsSchema }),
  handleSetStaffPermissions
);
router.post(
  '/:id/reset-password',
  requireCsrf,
  validateRequest({ body: resetStaffPasswordSchema }),
  handleResetStaffPassword
);

export default router;
