import { Router } from 'express';
import {
  createInitialOwnerSchema,
  handleCreateInitialOwner,
  handleGetSetupStatus,
} from '../controllers/setupController.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { validateRequest } from '../middleware/validate.js';

const router = Router();

router.get('/status', handleGetSetupStatus);
router.post(
  '/owner',
  authRateLimiter,
  validateRequest({ body: createInitialOwnerSchema }),
  handleCreateInitialOwner
);

export default router;
