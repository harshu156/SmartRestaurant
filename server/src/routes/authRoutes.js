import { Router } from 'express';
import {
  changePasswordSchema,
  handleChangePassword,
  handleGetCsrf,
  handleLogin,
  handleLogout,
  handleLogoutAll,
  handleMe,
  loginSchema,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { validateRequest } from '../middleware/validate.js';

const router = Router();

router.get('/csrf', handleGetCsrf);
router.post('/login', authRateLimiter, validateRequest({ body: loginSchema }), handleLogin);
router.post('/logout', requireCsrf, handleLogout);
router.post('/logout-all', requireAuth, requireCsrf, handleLogoutAll);
router.get('/me', requireAuth, handleMe);
router.post(
  '/change-password',
  requireAuth,
  requireCsrf,
  validateRequest({ body: changePasswordSchema }),
  handleChangePassword
);

export default router;
