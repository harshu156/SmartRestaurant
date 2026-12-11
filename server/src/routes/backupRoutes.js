import { Router } from 'express';
import { handleListBackups, handleRunBackup } from '../controllers/backupController.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';

const router = Router();

router.use(requireAuth, requirePermission('backup:manage'));

router.get('/', handleListBackups);
router.post('/run', requireCsrf, handleRunBackup);

export default router;
