import { z } from 'zod';
import { prisma } from '../config/database.js';
import { AppError } from '../utils/AppError.js';
import { verifyTableQrCredentials } from '../services/qrService.js';
import { getAllIntegrationStatuses } from '../services/integrationService.js';
import { placeCustomerOrder, serializeOrder } from '../services/orderService.js';
import { emitOrderEvent, emitWaiterCallEvent } from '../sockets/socketHandler.js';

export const placeCustomerOrderSchema = z.object({
  token: z.string().min(10, 'QR token is required.'),
  signature: z.string().min(32, 'QR signature is required.'),
  idempotencyKey: z.string().min(8, 'Idempotency key is required.').max(128),
  paymentMethod: z.enum(['ONLINE', 'CASH_AT_TABLE', 'CASH_AT_COUNTER']),
  customerNote: z.string().trim().max(400).optional().or(z.literal('')).nullable(),
  items: z
    .array(
      z.object({
        menuItemId: z.string().uuid(),
        quantity: z.coerce.number().int().min(1).max(50),
        specialInstructions: z.string().trim().max(250).optional().or(z.literal('')).nullable(),
      })
    )
    .min(1, 'Order must contain at least one item.')
    .max(50),
});

export const createWaiterCallSchema = z.object({
  token: z.string().min(10),
  signature: z.string().min(32),
  orderId: z.string().uuid().optional().nullable(),
  requestType: z.enum(['CALL_WAITER', 'REQUEST_WATER', 'BILL_REQUEST', 'ASSISTANCE']),
  note: z.string().trim().max(250).optional().or(z.literal('')).nullable(),
});

export const submitFeedbackSchema = z.object({
  token: z.string().min(10),
  signature: z.string().min(32),
  orderId: z.string().uuid(),
  rating: z.coerce.number().int().min(1).max(5),
  foodRating: z.coerce.number().int().min(1).max(5).optional().nullable(),
  serviceRating: z.coerce.number().int().min(1).max(5).optional().nullable(),
  comment: z.string().trim().max(600).optional().or(z.literal('')).nullable(),
});

export async function handleGetTableSession(req, res, next) {
  try {
    const { t, s } = req.query;
    const { table } = await verifyTableQrCredentials(t, s);

    const [settings, integrations, categories, items, recentOrders, openCalls] = await Promise.all([
      prisma.restaurantSettings.findFirst(),
      getAllIntegrationStatuses(),
      prisma.menuCategory.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
      prisma.menuItem.findMany({
        where: {
          isArchived: false,
          category: { isActive: true },
        },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        include: {
          category: { select: { id: true, name: true } },
        },
      }),
      prisma.order.findMany({
        where: {
          tableId: table.id,
          status: { in: ['PLACED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED'] },
        },
        orderBy: { createdAt: 'desc' },
        include: {
          table: true,
          items: true,
          payments: { orderBy: { createdAt: 'desc' } },
          feedback: true,
        },
      }),
      prisma.waiterCall.findMany({
        where: {
          tableId: table.id,
          status: { in: ['PENDING', 'ACKNOWLEDGED'] },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    res.json({
      ok: true,
      data: {
        table: {
          id: table.id,
          tableNumber: table.tableNumber,
          label: table.label,
          section: table.section,
          capacity: table.capacity,
        },
        restaurant: settings
          ? {
              ...settings,
              taxRatePercent: Number(settings.taxRatePercent),
            }
          : { isConfigured: false },
        integrations: {
          razorpayConfigured: integrations.RAZORPAY.configured,
          whatsappConfigured: integrations.WHATSAPP.configured,
        },
        categories,
        items: items.map((i) => ({ ...i, price: Number(i.price) })),
        activeOrders: recentOrders.map(serializeOrder),
        openWaiterCalls: openCalls,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function handlePlaceCustomerOrder(req, res, next) {
  try {
    const result = await placeCustomerOrder(req.body);
    if (!result.duplicatePrevented) {
      const io = req.app.get('io');
      emitOrderEvent(io, 'order:new', result.order);
    }

    res.status(result.duplicatePrevented ? 200 : 201).json({
      ok: true,
      duplicatePrevented: result.duplicatePrevented,
      data: result.order,
    });
  } catch (err) {
    next(err);
  }
}

export async function handleGetCustomerOrderStatus(req, res, next) {
  try {
    const { t, s } = req.query;
    const { table } = await verifyTableQrCredentials(t, s);

    const order = await prisma.order.findUnique({
      where: { id: req.params.orderId },
      include: {
        table: true,
        items: true,
        payments: { orderBy: { createdAt: 'desc' } },
        feedback: true,
      },
    });

    if (!order || order.tableId !== table.id) {
      return next(new AppError('Order not found for this table.', 404, 'ORDER_NOT_FOUND'));
    }

    res.json({ ok: true, data: serializeOrder(order) });
  } catch (err) {
    next(err);
  }
}

export async function handleCreateWaiterCall(req, res, next) {
  try {
    const { token, signature, orderId, requestType, note } = req.body;
    const { table } = await verifyTableQrCredentials(token, signature);

    if (orderId) {
      const order = await prisma.order.findUnique({ where: { id: orderId } });
      if (!order || order.tableId !== table.id) {
        return next(new AppError('Order does not match this table.', 400, 'INVALID_ORDER'));
      }
    }

    const call = await prisma.waiterCall.create({
      data: {
        tableId: table.id,
        orderId: orderId || null,
        requestType,
        note: note?.trim() || null,
        status: 'PENDING',
      },
      include: {
        table: { select: { id: true, tableNumber: true, label: true, section: true } },
      },
    });

    const io = req.app.get('io');
    emitWaiterCallEvent(io, 'waiter:call', call);

    res.status(201).json({ ok: true, data: call });
  } catch (err) {
    next(err);
  }
}

export async function handleListTableWaiterCalls(req, res, next) {
  try {
    const { t, s } = req.query;
    const { table } = await verifyTableQrCredentials(t, s);

    const calls = await prisma.waiterCall.findMany({
      where: { tableId: table.id },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    res.json({ ok: true, data: calls });
  } catch (err) {
    next(err);
  }
}

export async function handleSubmitFeedback(req, res, next) {
  try {
    const { token, signature, orderId, rating, foodRating, serviceRating, comment } = req.body;
    const { table } = await verifyTableQrCredentials(token, signature);

    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order || order.tableId !== table.id) {
      return next(new AppError('Order not found for this table.', 404, 'ORDER_NOT_FOUND'));
    }

    const existing = await prisma.customerFeedback.findUnique({ where: { orderId } });
    if (existing) {
      return next(new AppError('Feedback has already been submitted for this order.', 409, 'FEEDBACK_EXISTS'));
    }

    const feedback = await prisma.customerFeedback.create({
      data: {
        orderId,
        tableId: table.id,
        rating,
        foodRating: foodRating || null,
        serviceRating: serviceRating || null,
        comment: comment?.trim() || null,
      },
    });

    res.status(201).json({ ok: true, data: feedback });
  } catch (err) {
    next(err);
  }
}
