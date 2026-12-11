import { z } from 'zod';
import { prisma } from '../config/database.js';
import { AppError } from '../utils/AppError.js';
import { recordAuditLog } from '../utils/audit.js';
import { serializeOrder } from '../services/orderService.js';
import { emitWaiterCallEvent } from '../sockets/socketHandler.js';

export const updateWaiterCallSchema = z.object({
  status: z.enum(['ACKNOWLEDGED', 'COMPLETED']),
});

export async function handleGetWaiterOverview(_req, res, next) {
  try {
    const [tables, calls] = await Promise.all([
      prisma.restaurantTable.findMany({
        where: { isActive: true },
        orderBy: { tableNumber: 'asc' },
        include: {
          orders: {
            where: {
              status: { in: ['PLACED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED'] },
            },
            orderBy: { createdAt: 'desc' },
            include: {
              items: true,
              payments: { orderBy: { createdAt: 'desc' } },
            },
          },
        },
      }),
      prisma.waiterCall.findMany({
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        take: 100,
        include: {
          table: { select: { id: true, tableNumber: true, label: true, section: true } },
          handledBy: { select: { id: true, name: true } },
        },
      }),
    ]);

    res.json({
      ok: true,
      data: {
        tables: tables.map((t) => ({
          id: t.id,
          tableNumber: t.tableNumber,
          label: t.label,
          section: t.section,
          status: t.status,
          orders: t.orders.map(serializeOrder),
        })),
        calls,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function handleUpdateWaiterCall(req, res, next) {
  try {
    const existing = await prisma.waiterCall.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return next(new AppError('Waiter request not found.', 404, 'NOT_FOUND'));
    }

    const now = new Date();
    const updated = await prisma.waiterCall.update({
      where: { id: existing.id },
      data: {
        status: req.body.status,
        handledById: req.user.id,
        ...(req.body.status === 'ACKNOWLEDGED' && !existing.acknowledgedAt
          ? { acknowledgedAt: now }
          : {}),
        ...(req.body.status === 'COMPLETED' ? { completedAt: now } : {}),
      },
      include: {
        table: { select: { id: true, tableNumber: true, label: true, section: true } },
        handledBy: { select: { id: true, name: true } },
      },
    });

    await recordAuditLog(prisma, {
      actor: req.user,
      action: 'WAITER_CALL_UPDATED',
      entityType: 'WaiterCall',
      entityId: updated.id,
      req,
      details: { status: req.body.status, tableNumber: updated.table?.tableNumber },
    });

    const io = req.app.get('io');
    emitWaiterCallEvent(io, 'waiter:call_updated', updated);

    res.json({ ok: true, data: updated });
  } catch (err) {
    next(err);
  }
}
