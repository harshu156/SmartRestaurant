import { listAvailableBackups, runDatabaseBackup } from '../services/backupService.js';
import { prisma } from '../config/database.js';
import { recordAuditLog } from '../utils/audit.js';

export async function handleListBackups(_req, res, next) {
  try {
    const backups = await listAvailableBackups();
    res.json({ ok: true, data: backups });
  } catch (err) {
    next(err);
  }
}

export async function handleRunBackup(req, res, next) {
  try {
    const result = await runDatabaseBackup();
    await recordAuditLog(prisma, {
      actor: req.user,
      action: 'DATABASE_BACKUP_TRIGGERED',
      entityType: 'Database',
      entityId: result.fileName,
      req,
      details: result,
    });
    res.status(201).json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
}
