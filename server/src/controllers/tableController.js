import { z } from 'zod';
import { prisma } from '../config/database.js';
import { AppError } from '../utils/AppError.js';
import { recordAuditLog } from '../utils/audit.js';
import {
  buildTableQrUrl,
  generateQrRenderArtifacts,
  issueQrTokenForTable,
} from '../services/qrService.js';

export const createTableSchema = z.object({
  tableNumber: z.string().trim().min(1, 'Table number is required.').max(25),
  label: z.string().trim().max(80).optional().or(z.literal('')).nullable(),
  capacity: z.coerce.number().int().min(1).max(40).default(4),
  section: z.string().trim().max(60).optional().or(z.literal('')).nullable(),
  isActive: z.boolean().default(true),
});

export const updateTableSchema = createTableSchema.partial().extend({
  status: z.enum(['AVAILABLE', 'OCCUPIED', 'RESERVED', 'INACTIVE']).optional(),
});

export async function handleListTables(_req, res, next) {
  try {
    const tables = await prisma.restaurantTable.findMany({
      orderBy: { tableNumber: 'asc' },
      include: {
        qrTokens: {
          where: { isActive: true },
          take: 1,
          orderBy: { createdAt: 'desc' },
        },
        orders: {
          where: {
            status: { in: ['PLACED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED'] },
          },
          select: {
            id: true,
            orderNumber: true,
            status: true,
            paymentStatus: true,
            totalAmount: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
        },
        waiterCalls: {
          where: { status: { in: ['PENDING', 'ACKNOWLEDGED'] } },
          select: { id: true, requestType: true, status: true },
        },
      },
    });

    const formatted = tables.map((t) => {
      const activeToken = t.qrTokens[0] || null;
      return {
        id: t.id,
        tableNumber: t.tableNumber,
        label: t.label,
        capacity: t.capacity,
        section: t.section,
        isActive: t.isActive,
        status: t.status,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
        activeQr: activeToken
          ? {
              id: activeToken.id,
              createdAt: activeToken.createdAt,
              qrUrl: buildTableQrUrl(activeToken.token, activeToken.signature),
            }
          : null,
        activeOrders: t.orders.map((o) => ({ ...o, totalAmount: Number(o.totalAmount) })),
        activeCalls: t.waiterCalls,
      };
    });

    res.json({ ok: true, data: formatted });
  } catch (err) {
    next(err);
  }
}

export async function handleCreateTable(req, res, next) {
  try {
    const created = await prisma.$transaction(async (tx) => {
      const table = await tx.restaurantTable.create({
        data: {
          tableNumber: req.body.tableNumber,
          label: req.body.label || null,
          capacity: req.body.capacity,
          section: req.body.section || null,
          isActive: req.body.isActive,
          status: req.body.isActive ? 'AVAILABLE' : 'INACTIVE',
        },
      });

      const qrToken = await issueQrTokenForTable(tx, table.id, req.user.id);

      await recordAuditLog(tx, {
        actor: req.user,
        action: 'TABLE_CREATED',
        entityType: 'RestaurantTable',
        entityId: table.id,
        req,
        details: { tableNumber: table.tableNumber },
      });

      return { table, qrToken };
    });

    const qrArtifacts = await generateQrRenderArtifacts(created.qrToken);

    res.status(201).json({
      ok: true,
      data: {
        ...created.table,
        activeQr: qrArtifacts,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function handleUpdateTable(req, res, next) {
  try {
    const existing = await prisma.restaurantTable.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return next(new AppError('Table not found.', 404, 'NOT_FOUND'));
    }

    let nextStatus = req.body.status;
    if (req.body.isActive === false && !nextStatus) {
      nextStatus = 'INACTIVE';
    } else if (req.body.isActive === true && existing.status === 'INACTIVE' && !nextStatus) {
      nextStatus = 'AVAILABLE';
    }

    const updated = await prisma.restaurantTable.update({
      where: { id: req.params.id },
      data: {
        ...(req.body.tableNumber !== undefined ? { tableNumber: req.body.tableNumber } : {}),
        ...(req.body.label !== undefined ? { label: req.body.label || null } : {}),
        ...(req.body.capacity !== undefined ? { capacity: req.body.capacity } : {}),
        ...(req.body.section !== undefined ? { section: req.body.section || null } : {}),
        ...(req.body.isActive !== undefined ? { isActive: req.body.isActive } : {}),
        ...(nextStatus ? { status: nextStatus } : {}),
      },
    });

    await recordAuditLog(prisma, {
      actor: req.user,
      action: 'TABLE_UPDATED',
      entityType: 'RestaurantTable',
      entityId: updated.id,
      req,
      details: req.body,
    });

    res.json({ ok: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function handleGetTableQr(req, res, next) {
  try {
    const table = await prisma.restaurantTable.findUnique({
      where: { id: req.params.id },
      include: {
        qrTokens: {
          where: { isActive: true },
          take: 1,
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!table) {
      return next(new AppError('Table not found.', 404, 'NOT_FOUND'));
    }

    let qrToken = table.qrTokens[0];
    if (!qrToken) {
      qrToken = await issueQrTokenForTable(prisma, table.id, req.user.id);
    }

    const artifacts = await generateQrRenderArtifacts(qrToken);
    res.json({
      ok: true,
      data: {
        tableId: table.id,
        tableNumber: table.tableNumber,
        label: table.label,
        section: table.section,
        ...artifacts,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function handleRegenerateTableQr(req, res, next) {
  try {
    const table = await prisma.restaurantTable.findUnique({ where: { id: req.params.id } });
    if (!table) {
      return next(new AppError('Table not found.', 404, 'NOT_FOUND'));
    }

    const newQrToken = await prisma.$transaction(async (tx) => {
      const token = await issueQrTokenForTable(tx, table.id, req.user.id);
      await recordAuditLog(tx, {
        actor: req.user,
        action: 'QR_TOKEN_REGENERATED',
        entityType: 'RestaurantTable',
        entityId: table.id,
        req,
        details: { tableNumber: table.tableNumber, newTokenId: token.id },
      });
      return token;
    });

    const artifacts = await generateQrRenderArtifacts(newQrToken);
    res.json({
      ok: true,
      message: 'New QR code generated. Previous QR codes for this table are now revoked.',
      data: {
        tableId: table.id,
        tableNumber: table.tableNumber,
        label: table.label,
        section: table.section,
        ...artifacts,
      },
    });
  } catch (err) {
    next(err);
  }
}
