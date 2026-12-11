import { z } from 'zod';
import { prisma } from '../config/database.js';
import { verifyTableQrCredentials } from '../services/qrService.js';
import {
  createRazorpayOrderForOrder,
  processRazorpayWebhook,
  recordPaymentRefund,
  verifyCashPayment,
  verifyRazorpayPaymentSignature,
} from '../services/paymentService.js';
import { serializeOrder } from '../services/orderService.js';
import { emitOrderEvent } from '../sockets/socketHandler.js';

export const createRazorpayOrderSchema = z.object({
  token: z.string().min(10),
  signature: z.string().min(32),
  orderId: z.string().uuid(),
});

export const verifyRazorpaySchema = z.object({
  token: z.string().min(10),
  signature: z.string().min(32),
  orderId: z.string().uuid(),
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

export const refundSchema = z.object({
  amount: z.coerce.number().positive('Refund amount must be positive.'),
  reason: z.string().trim().min(3, 'Refund reason is required.').max(300),
});

export async function handleCreateRazorpayOrder(req, res, next) {
  try {
    const { table } = await verifyTableQrCredentials(req.body.token, req.body.signature);
    const data = await createRazorpayOrderForOrder(req.body.orderId, table.id);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
}

export async function handleVerifyRazorpayPayment(req, res, next) {
  try {
    const { table } = await verifyTableQrCredentials(req.body.token, req.body.signature);
    const result = await verifyRazorpayPaymentSignature({
      orderId: req.body.orderId,
      tableId: table.id,
      razorpayOrderId: req.body.razorpay_order_id,
      razorpayPaymentId: req.body.razorpay_payment_id,
      razorpaySignature: req.body.razorpay_signature,
    });

    const serializedOrder = serializeOrder(result.order);
    const io = req.app.get('io');
    emitOrderEvent(io, 'order:updated', serializedOrder);

    res.json({
      ok: true,
      message: 'Payment verified and confirmed.',
      data: {
        order: serializedOrder,
        payment: { ...result.payment, amount: Number(result.payment.amount) },
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function handleRazorpayWebhook(req, res, next) {
  try {
    const sig = req.get('x-razorpay-signature');
    const result = await processRazorpayWebhook(req.body, sig);
    if (result.order) {
      const io = req.app.get('io');
      emitOrderEvent(io, 'order:updated', serializeOrder(result.order));
    }
    res.json({ ok: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function handleListPayments(req, res, next) {
  try {
    const { status, method, from, to } = req.query;
    const where = {
      ...(status ? { status: String(status) } : {}),
      ...(method ? { method: String(method) } : {}),
      ...(from || to
        ? {
            createdAt: {
              ...(from ? { gte: new Date(String(from)) } : {}),
              ...(to ? { lte: new Date(String(to)) } : {}),
            },
          }
        : {}),
    };

    const payments = await prisma.payment.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 250,
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            table: { select: { tableNumber: true } },
          },
        },
        verifiedBy: { select: { id: true, name: true } },
        events: { orderBy: { createdAt: 'desc' } },
      },
    });

    res.json({
      ok: true,
      data: payments.map((p) => ({
        ...p,
        amount: Number(p.amount),
        refundedAmount: Number(p.refundedAmount),
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function handleVerifyCashPayment(req, res, next) {
  try {
    const result = await verifyCashPayment(req.params.id, req.user, req);
    const serialized = serializeOrder(result.order);
    const io = req.app.get('io');
    emitOrderEvent(io, 'order:updated', serialized);

    res.json({
      ok: true,
      message: 'Cash payment verified.',
      data: {
        payment: { ...result.payment, amount: Number(result.payment.amount) },
        order: serialized,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function handleRefundPayment(req, res, next) {
  try {
    const result = await recordPaymentRefund(req.params.id, req.body, req.user, req);
    const serialized = serializeOrder(result.order);
    const io = req.app.get('io');
    emitOrderEvent(io, 'order:updated', serialized);

    res.json({
      ok: true,
      message: 'Refund recorded.',
      data: {
        payment: {
          ...result.payment,
          amount: Number(result.payment.amount),
          refundedAmount: Number(result.payment.refundedAmount),
        },
        order: serialized,
      },
    });
  } catch (err) {
    next(err);
  }
}
