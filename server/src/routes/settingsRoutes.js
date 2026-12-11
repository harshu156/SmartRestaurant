import { Router } from 'express';
import {
  handleClearIntegration,
  handleGetAdminSettings,
  handleGetPublicSettings,
  handleSaveIntegration,
  handleUpdateRestaurantSettings,
  handleUploadLogo,
  updateRestaurantSettingsSchema,
} from '../controllers/settingsController.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import { imageUploadMiddleware } from '../middleware/upload.js';
import { validateRequest } from '../middleware/validate.js';

const router = Router();

router.get('/public', handleGetPublicSettings);
router.get('/admin', requireAuth, requirePermission('settings:manage'), handleGetAdminSettings);
router.put(
  '/restaurant',
  requireAuth,
  requireCsrf,
  requirePermission('settings:manage'),
  validateRequest({ body: updateRestaurantSettingsSchema }),
  handleUpdateRestaurantSettings
);
router.post(
  '/logo',
  requireAuth,
  requireCsrf,
  requirePermission('settings:manage'),
  imageUploadMiddleware,
  handleUploadLogo
);
router.put(
  '/integrations/:provider',
  requireAuth,
  requireCsrf,
  requirePermission('integrations:manage'),
  handleSaveIntegration
);
router.delete(
  '/integrations/:provider',
  requireAuth,
  requireCsrf,
  requirePermission('integrations:manage'),
  handleClearIntegration
);

export default router;
