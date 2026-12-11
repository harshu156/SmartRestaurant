import { Router } from 'express';
import {
  createCategorySchema,
  createMenuItemSchema,
  handleArchiveOrDeleteMenuItem,
  handleCreateCategory,
  handleCreateMenuItem,
  handleDeleteCategory,
  handleListCategories,
  handleListMenuItems,
  handleUpdateCategory,
  handleUpdateMenuItem,
  handleUploadMenuItemImage,
  updateCategorySchema,
  updateMenuItemSchema,
} from '../controllers/menuController.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import { imageUploadMiddleware } from '../middleware/upload.js';
import { validateRequest } from '../middleware/validate.js';

const router = Router();

router.get('/categories', handleListCategories);
router.post(
  '/categories',
  requireAuth,
  requireCsrf,
  requirePermission('menu:write'),
  validateRequest({ body: createCategorySchema }),
  handleCreateCategory
);
router.patch(
  '/categories/:id',
  requireAuth,
  requireCsrf,
  requirePermission('menu:write'),
  validateRequest({ body: updateCategorySchema }),
  handleUpdateCategory
);
router.delete(
  '/categories/:id',
  requireAuth,
  requireCsrf,
  requirePermission('menu:write'),
  handleDeleteCategory
);

router.get('/items', handleListMenuItems);
router.post(
  '/items',
  requireAuth,
  requireCsrf,
  requirePermission('menu:write'),
  validateRequest({ body: createMenuItemSchema }),
  handleCreateMenuItem
);
router.patch(
  '/items/:id',
  requireAuth,
  requireCsrf,
  requirePermission('menu:write'),
  validateRequest({ body: updateMenuItemSchema }),
  handleUpdateMenuItem
);
router.post(
  '/items/:id/image',
  requireAuth,
  requireCsrf,
  requirePermission('menu:write'),
  imageUploadMiddleware,
  handleUploadMenuItemImage
);
router.delete(
  '/items/:id',
  requireAuth,
  requireCsrf,
  requirePermission('menu:write'),
  handleArchiveOrDeleteMenuItem
);

export default router;
