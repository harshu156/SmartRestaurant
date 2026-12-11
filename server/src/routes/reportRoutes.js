import { Router } from 'express';
import {
  handleExportReport,
  handleGetDashboardMetrics,
  handleGetReportData,
  handleListAuditLogs,
  handleListNotifications,
  handleRetryNotification,
  handleTriggerDailySummary,
} from '../controllers/reportController.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';

const router = Router();

router.use(requireAuth);

router.get('/dashboard', requirePermission('dashboard:view'), handleGetDashboardMetrics);
router.get('/data', requirePermission('reports:view'), handleGetReportData);
router.get('/export', requirePermission('reports:export'), handleExportReport);
router.get('/audit-logs', requirePermission('audit:view'), handleListAuditLogs);
router.get('/notifications', requirePermission('reports:view'), handleListNotifications);
router.post('/notifications/daily-summary', requireCsrf, requirePermission('reports:view'), handleTriggerDailySummary);
router.post('/notifications/:id/retry', requireCsrf, requirePermission('reports:view'), handleRetryNotification);

export default router;
