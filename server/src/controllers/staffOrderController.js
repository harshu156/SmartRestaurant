import { z } from 'zod';
import { prisma } from '../config/database.js';
import { AppError } from '../utils/AppError.js';
import {
  cancelOrderWithReason,
  serializeOrder,
  transitionOrderStatus,
} from '../services/orderService.js';
import { emitOrderEvent } from '../sockets/socketHandler.js';

export const updateOrderStatusSchema = z.object({
  status: z.enum(['ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'COMPLETED']),
});

export const cancelOrderSchema = z.object({
  reason: z.string().trim().min(3, 'Cancellation reason is required.').max(300),
});

export async function handleListOrders(req, res, next) {
  try {
    const { status, paymentStatus, tableId, search, from, to, limit } = req.query;

    const where = {
      ...(status ? { status: String(status) } : {}),
      ...(paymentStatus ? { paymentStatus: String(paymentStatus) } : {}),
      ...(tableId ? { tableId: String(tableId) } : {}),
      ...(from || to
        ? {
            createdAt: {
              ...(from ? { gte: new Date(String(from)) } : {}),
              ...(to ? { lte: new Date(String(to)) } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { orderNumber: { contains: String(search), mode: 'insensitive' } },
              { table: { tableNumber: { contains: String(search), mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const orders = await prisma.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: Math.min(200, Math.max(1, Number(limit || 100))),
      include: {
        table: true,
        items: true,
        payments: { orderBy: { createdAt: 'desc' } },
        feedback: true,
      },
    });

    res.json({ ok: true, data: orders.map(serializeOrder) });
  } catch (err) {
    next(err);
  }
}

export async function handleListKitchenOrders(_req, res, next) {
  try {
    const orders = await prisma.order.findMany({
      where: {
        status: { in: ['PLACED', 'ACCEPTED', 'PREPARING', 'READY'] },
      },
      orderBy: { createdAt: 'asc' },
      include: {
        table: true,
        items: true,
        payments: { orderBy: { createdAt: 'desc' } },
      },
    });

    res.json({ ok: true, data: orders.map(serializeOrder) });
  } catch (err) {
    next(err);
  }
}

export async function handleGetOrderById(req, res, next) {
  try {
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: {
        table: true,
        items: true,
        payments: {
          orderBy: { createdAt: 'desc' },
          include: { events: { orderBy: { createdAt: 'desc' } } },
        },
        feedback: true,
      },
    });

    if (!order) {
      return next(new AppError('Order not found.', 404, 'ORDER_NOT_FOUND'));
    }

    res.json({ ok: true, data: serializeOrder(order) });
  } catch (err) {
    next(err);
  }
}

export async function handleUpdateOrderStatus(req, res, next) {
  try {
    const updated = await transitionOrderStatus(req.params.id, req.body.status, req.user, req);
    const io = req.app.get('io');
    emitOrderEvent(io, 'order:updated', updated);

    res.json({ ok: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function handleCancelOrder(req, res, next) {
  try {
    const cancelled = await cancelOrderWithReason(req.params.id, req.body.reason, req.user, req);
    const io = req.app.get('io');
    emitOrderEvent(io, 'order:updated', cancelled);

    res.json({ ok: true, message: 'Order cancelled.', data: cancelled });
  } catch (err) {
    next(err);
  }
}

export async function handleGetOrderBill(req, res, next) {
  try {
    const [order, settings] = await Promise.all([
      prisma.order.findUnique({
        where: { id: req.params.id },
        include: {
          table: true,
          items: true,
          payments: { orderBy: { createdAt: 'desc' } },
        },
      }),
      prisma.restaurantSettings.findFirst(),
    ]);

    if (!order) {
      return next(new AppError('Order not found.', 404, 'ORDER_NOT_FOUND'));
    }

    res.json({
      ok: true,
      data: {
        restaurant: settings
          ? {
              name: settings.name,
              addressLine1: settings.addressLine1,
              addressLine2: settings.addressLine2,
              city: settings.city,
              state: settings.state,
              postalCode: settings.postalCode,
              phone: settings.phone,
              email: settings.email,
              gstin: settings.gstin,
              currency: settings.currency,
              currencySymbol: settings.currencySymbol,
              taxLabel: settings.taxLabel,
            }
          : null,
        order: serializeOrder(order),
      },
    });
  } catch (err) {
    next(err);
  }
}
