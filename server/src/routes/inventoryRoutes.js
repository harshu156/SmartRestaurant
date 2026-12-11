import { Router } from 'express';
import {
  createInventoryItemSchema,
  handleCreateInventoryItem,
  handleGetMenuRecipe,
  handleListInventory,
  handleListStockTransactions,
  handleRecordStockTransaction,
  handleSetMenuRecipe,
  handleUpdateInventoryItem,
  setMenuRecipeSchema,
  stockTransactionSchema,
  updateInventoryItemSchema,
} from '../controllers/inventoryController.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import { validateRequest } from '../middleware/validate.js';

const router = Router();

router.use(requireAuth);

router.get('/', requirePermission('inventory:read'), handleListInventory);
router.post(
  '/',
  requireCsrf,
  requirePermission('inventory:manage'),
  validateRequest({ body: createInventoryItemSchema }),
  handleCreateInventoryItem
);
router.patch(
  '/:id',
  requireCsrf,
  requirePermission('inventory:manage'),
  validateRequest({ body: updateInventoryItemSchema }),
  handleUpdateInventoryItem
);
router.post(
  '/:id/transactions',
  requireCsrf,
  requirePermission('inventory:manage'),
  validateRequest({ body: stockTransactionSchema }),
  handleRecordStockTransaction
);
router.get('/transactions', requirePermission('inventory:read'), handleListStockTransactions);
router.get('/recipes/:menuItemId', requirePermission('inventory:read'), handleGetMenuRecipe);
router.put(
  '/recipes/:menuItemId',
  requireCsrf,
  requirePermission('inventory:manage'),
  validateRequest({ body: setMenuRecipeSchema }),
  handleSetMenuRecipe
);

export default router;
