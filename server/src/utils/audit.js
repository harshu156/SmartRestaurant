import { logger } from './logger.js';

export async function recordAuditLog(db, {
  actor = null,
  action,
  entityType,
  entityId = null,
  req = null,
  details = null,
}) {
  try {
    await db.auditLog.create({
      data: {
        actorId: actor?.id || null,
        actorEmail: actor?.email || null,
        actorRole: actor?.roleName || actor?.role?.name || null,
        action,
        entityType,
        entityId: entityId ? String(entityId) : null,
        ipAddress: req?.ip || req?.socket?.remoteAddress || null,
        userAgent: req?.get?.('user-agent')?.slice(0, 255) || null,
        details: details || undefined,
      },
    });
  } catch (err) {
    logger.error('Failed to persist audit log', { action, entityType, error: err.message });
  }
}
