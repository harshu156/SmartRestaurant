import crypto from 'node:crypto';
import Razorpay from 'razorpay';
import { prisma } from '../config/database.js';
import { AppError } from '../utils/AppError.js';
import { safeEqualHex } from '../utils/crypto.js';
import { recordAuditLog } from '../utils/audit.js';
import { getResolvedIntegrationCredentials } from './integrationService.js';
import { notifyPaymentConfirmedWhatsApp } from './whatsappService.js';

async function getRazorpayClientOrThrow() {
  const creds = await getResolvedIntegrationCredentials('RAZORPAY');
  if (!creds.configured) {
    throw new AppError(
      'Razorpay online payments are not configured. Please pay by cash or ask the owner to configure Razorpay.',
      503,
      'INTEGRATION_NOT_CONFIGURED'
    );
  }
  const client = new Razorpay({
    key_id: creds.keyId,
    key_secret: creds.keySecret,
  });
  return { client, creds };
}

export async function createRazorpayOrderForOrder(orderId, tableId) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      payments: { orderBy: { createdAt: 'desc' }, take: 1 },
    },
  });

  if (!order || order.tableId !== tableId) {
    throw new AppError('Order not found for this table.', 404, 'ORDER_NOT_FOUND');
  }

  if (order.status === 'CANCELLED') {
    throw new AppError('Cannot pay for a cancelled order.', 400, 'ORDER_CANCELLED');
  }

  if (order.paymentStatus === 'PAID') {
    throw new AppError('Order is already paid.', 400, 'ALREADY_PAID');
  }

  const { client, creds } = await getRazorpayClientOrThrow();
  const settings = await prisma.restaurantSettings.findFirst();
  const currency = settings?.currency || 'INR';
  const amountPaise = Math.round(Number(order.totalAmount) * 100);

  const rzpOrder = await client.orders.create({
    amount: amountPaise,
    currency,
    receipt: order.orderNumber,
    notes: {
      orderId: order.id,
      orderNumber: order.orderNumber,
    },
  });

  const existingPayment = order.payments[0];
  const payment = existingPayment
    ? await prisma.payment.update({
        where: { id: existingPayment.id },
        data: {
          method: 'ONLINE',
          gateway: 'RAZORPAY',
          gatewayOrderId: rzpOrder.id,
          currency,
        },
      })
    : await prisma.payment.create({
        data: {
          orderId: order.id,
          method: 'ONLINE',
          status: 'PENDING',
          amount: order.totalAmount,
          currency,
          gateway: 'RAZORPAY',
          gatewayOrderId: rzpOrder.id,
        },
      });

  await prisma.paymentEvent.create({
    data: {
      paymentId: payment.id,
      eventType: 'RAZORPAY_ORDER_CREATED',
      status: 'CREATED',
      payload: { razorpayOrderId: rzpOrder.id, amountPaise, currency },
    },
  });

  return {
    keyId: creds.keyId,
    razorpayOrderId: rzpOrder.id,
    amount: amountPaise,
    currency,
    orderNumber: order.orderNumber,
    orderId: order.id,
  };
}

export async function verifyRazorpayPaymentSignature({
  orderId,
  tableId,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
}) {
  const { creds } = await getRazorpayClientOrThrow();

  const expectedSignature = crypto
    .createHmac('sha256', creds.keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  if (!safeEqualHex(expectedSignature, razorpaySignature)) {
    throw new AppError('Razorpay payment signature verification failed.', 400, 'INVALID_SIGNATURE');
  }

  const result = await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { gatewayOrderId: razorpayOrderId },
      include: { order: { include: { table: true, items: true } } },
    });

    if (!payment || payment.orderId !== orderId || payment.order.tableId !== tableId) {
      throw new AppError('Matching payment record not found.', 404, 'PAYMENT_NOT_FOUND');
    }

    if (payment.status === 'PAID') {
      return { payment, order: payment.order, alreadyPaid: true };
    }

    const paidAt = new Date();
    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: 'PAID',
        gatewayPaymentId: razorpayPaymentId,
        gatewaySignature: razorpaySignature,
        paidAt,
      },
    });

    const updatedOrder = await tx.order.update({
      where: { id: payment.orderId },
      data: {
        paymentStatus: 'PAID',
        paymentMethod: 'ONLINE',
      },
      include: {
        table: true,
        items: true,
        payments: { orderBy: { createdAt: 'desc' } },
      },
    });

    await tx.paymentEvent.create({
      data: {
        paymentId: updatedPayment.id,
        eventType: 'RAZORPAY_PAYMENT_VERIFIED',
        gatewayEventId: `verify_${razorpayPaymentId}`,
        status: 'PAID',
        payload: { razorpayOrderId, razorpayPaymentId },
      },
    });

    return { payment: updatedPayment, order: updatedOrder, alreadyPaid: false };
  });

  if (!result.alreadyPaid) {
    notifyPaymentConfirmedWhatsApp(result.order, result.payment).catch(() => {});
  }

  return result;
}

export async function processRazorpayWebhook(rawBodyBuffer, signatureHeader) {
  const creds = await getResolvedIntegrationCredentials('RAZORPAY');
  if (!creds.configured || !creds.webhookSecret) {
    throw new AppError('Razorpay webhook secret is not configured.', 503, 'INTEGRATION_NOT_CONFIGURED');
  }

  const expectedSig = crypto
    .createHmac('sha256', creds.webhookSecret)
    .update(rawBodyBuffer)
    .digest('hex');

  if (!safeEqualHex(expectedSig, String(signatureHeader || ''))) {
    throw new AppError('Invalid Razorpay webhook signature.', 400, 'INVALID_WEBHOOK_SIGNATURE');
  }

  const payload = JSON.parse(rawBodyBuffer.toString('utf8'));
  const eventType = payload.event;
  const paymentEntity = payload?.payload?.payment?.entity;
  const gatewayOrderId = paymentEntity?.order_id;
  const gatewayPaymentId = paymentEntity?.id;
  const gatewayEventId = payload?.account_id
    ? `${eventType}_${gatewayPaymentId || gatewayOrderId}_${payload.created_at}`
    : null;

  if (!gatewayOrderId) {
    return { ignored: true, reason: 'No gatewayOrderId in webhook payload' };
  }

  const result = await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { gatewayOrderId },
      include: { order: { include: { table: true, items: true } } },
    });

    if (!payment) {
      return { ignored: true, reason: 'Payment record not found' };
    }

    if (gatewayEventId) {
      const existingEvent = await tx.paymentEvent.findUnique({
        where: { gatewayEventId },
      });
      if (existingEvent) {
        return { duplicate: true, order: payment.order };
      }
    }

    let nextPaymentStatus = payment.status;
    let nextOrderPaymentStatus = payment.order.paymentStatus;
    let paidAt = payment.paidAt;

    if (eventType === 'payment.captured') {
      nextPaymentStatus = 'PAID';
      nextOrderPaymentStatus = 'PAID';
      paidAt = payment.paidAt || new Date();
    } else if (eventType === 'payment.failed' && payment.status !== 'PAID') {
      nextPaymentStatus = 'FAILED';
      nextOrderPaymentStatus = 'FAILED';
    }

    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: nextPaymentStatus,
        gatewayPaymentId: gatewayPaymentId || payment.gatewayPaymentId,
        paidAt,
      },
    });

    const updatedOrder = await tx.order.update({
      where: { id: payment.orderId },
      data: { paymentStatus: nextOrderPaymentStatus },
      include: { table: true, items: true, payments: { orderBy: { createdAt: 'desc' } } },
    });

    await tx.paymentEvent.create({
      data: {
        paymentId: updatedPayment.id,
        eventType: `WEBHOOK_${eventType}`,
        gatewayEventId,
        status: nextPaymentStatus,
        payload,
      },
    });

    return { updatedPayment, order: updatedOrder, captured: eventType === 'payment.captured' };
  });

  if (result.captured && result.updatedPayment) {
    notifyPaymentConfirmedWhatsApp(result.order, result.updatedPayment).catch(() => {});
  }

  return result;
}

export async function verifyCashPayment(paymentId, actor, req) {
  const result = await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      include: { order: { include: { table: true, items: true } } },
    });

    if (!payment) {
      throw new AppError('Payment record not found.', 404, 'NOT_FOUND');
    }

    if (payment.order.status === 'CANCELLED') {
      throw new AppError('Cannot verify payment for a cancelled order.', 400, 'ORDER_CANCELLED');
    }

    if (payment.status === 'PAID') {
      throw new AppError('Payment is already marked as paid.', 400, 'ALREADY_PAID');
    }

    const paidAt = new Date();
    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: 'PAID',
        gateway: 'CASH',
        verifiedById: actor.id,
        paidAt,
      },
    });

    const updatedOrder = await tx.order.update({
      where: { id: payment.orderId },
      data: { paymentStatus: 'PAID' },
      include: {
        table: true,
        items: true,
        payments: { orderBy: { createdAt: 'desc' } },
      },
    });

    await tx.paymentEvent.create({
      data: {
        paymentId: updatedPayment.id,
        eventType: 'CASH_PAYMENT_VERIFIED',
        status: 'PAID',
        payload: { verifiedById: actor.id, verifiedByEmail: actor.email },
      },
    });

    await recordAuditLog(tx, {
      actor,
      action: 'CASH_PAYMENT_VERIFIED',
      entityType: 'Payment',
      entityId: updatedPayment.id,
      req,
      details: { orderNumber: updatedOrder.orderNumber, amount: Number(updatedPayment.amount) },
    });

    return { payment: updatedPayment, order: updatedOrder };
  });

  notifyPaymentConfirmedWhatsApp(result.order, result.payment).catch(() => {});
  return result;
}

export async function recordPaymentRefund(paymentId, { amount, reason }, actor, req) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      include: { order: { include: { table: true, items: true } } },
    });

    if (!payment) {
      throw new AppError('Payment not found.', 404, 'NOT_FOUND');
    }

    if (!['PAID', 'PARTIALLY_REFUNDED'].includes(payment.status)) {
      throw new AppError('Only paid transactions can be refunded.', 400, 'INVALID_PAYMENT_STATE');
    }

    const totalPaid = Number(payment.amount);
    const alreadyRefunded = Number(payment.refundedAmount);
    const remaining = Number((totalPaid - alreadyRefunded).toFixed(2));

    if (amount > remaining) {
      throw new AppError(
        `Refund amount exceeds remaining refundable balance (INR ${remaining.toFixed(2)}).`,
        400,
        'REFUND_EXCEEDS_PAID'
      );
    }

    const nextRefundedTotal = Number((alreadyRefunded + amount).toFixed(2));
    const nextStatus = nextRefundedTotal >= totalPaid ? 'REFUNDED' : 'PARTIALLY_REFUNDED';

    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: nextStatus,
        refundedAmount: nextRefundedTotal.toFixed(2),
        refundReason: reason,
        refundedAt: new Date(),
      },
    });

    const updatedOrder = await tx.order.update({
      where: { id: payment.orderId },
      data: { paymentStatus: nextStatus },
      include: {
        table: true,
        items: true,
        payments: { orderBy: { createdAt: 'desc' } },
      },
    });

    await tx.paymentEvent.create({
      data: {
        paymentId: updatedPayment.id,
        eventType: 'REFUND_RECORDED',
        status: nextStatus,
        payload: { refundAmount: amount, totalRefunded: nextRefundedTotal, reason, actorId: actor.id },
      },
    });

    await recordAuditLog(tx, {
      actor,
      action: 'PAYMENT_REFUNDED',
      entityType: 'Payment',
      entityId: updatedPayment.id,
      req,
      details: { amount, reason, nextStatus },
    });

    return { payment: updatedPayment, order: updatedOrder };
  });
}
