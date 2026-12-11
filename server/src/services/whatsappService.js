import { prisma } from '../config/database.js';
import { getResolvedIntegrationCredentials } from './integrationService.js';
import { logger } from '../utils/logger.js';

function normalizePhone(phone) {
  return String(phone || '').replace(/[^0-9]/g, '');
}

async function sendWhatsAppTextWithRetry(creds, toPhone, text) {
  const cleanRecipient = normalizePhone(toPhone);
  if (!cleanRecipient) {
    throw new Error('Recipient WhatsApp phone number is missing.');
  }

  const endpoint = `https://graph.facebook.com/${creds.apiVersion}/${creds.phoneNumberId}/messages`;
  let lastError = null;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${creds.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: cleanRecipient,
          type: 'text',
          text: { preview_url: false, body: text },
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const apiErr = data?.error?.message || `HTTP ${response.status}`;
        throw new Error(apiErr);
      }

      return {
        attempts: attempt,
        externalMessageId: data?.messages?.[0]?.id || null,
      };
    } catch (err) {
      lastError = err;
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }

  const finalError = new Error(lastError?.message || 'WhatsApp API call failed.');
  finalError.attempts = 3;
  throw finalError;
}

export async function dispatchWhatsAppNotification({
  eventType,
  messageText,
  recipientOverride = null,
  orderId = null,
}) {
  const creds = await getResolvedIntegrationCredentials('WHATSAPP');
  const recipient = recipientOverride || creds.ownerPhone || null;

  if (!creds.configured) {
    return prisma.notification.create({
      data: {
        channel: 'WHATSAPP',
        eventType,
        recipient,
        status: 'SKIPPED_UNCONFIGURED',
        attempts: 0,
        errorMessage: 'WhatsApp Business Cloud API is not configured.',
        payload: { messageText },
        orderId,
      },
    });
  }

  if (!recipient) {
    return prisma.notification.create({
      data: {
        channel: 'WHATSAPP',
        eventType,
        recipient: null,
        status: 'FAILED',
        attempts: 0,
        errorMessage: 'Owner WhatsApp recipient phone number is not configured.',
        payload: { messageText },
        orderId,
      },
    });
  }

  try {
    const result = await sendWhatsAppTextWithRetry(creds, recipient, messageText);
    return prisma.notification.create({
      data: {
        channel: 'WHATSAPP',
        eventType,
        recipient,
        status: 'SENT',
        attempts: result.attempts,
        externalMessageId: result.externalMessageId,
        payload: { messageText },
        orderId,
      },
    });
  } catch (err) {
    logger.warn('WhatsApp notification failed', { eventType, error: err.message });
    return prisma.notification.create({
      data: {
        channel: 'WHATSAPP',
        eventType,
        recipient,
        status: 'FAILED',
        attempts: err.attempts || 1,
        errorMessage: err.message,
        payload: { messageText },
        orderId,
      },
    });
  }
}

export async function notifyNewOrderWhatsApp(order) {
  const tableLabel = order.table?.tableNumber || 'Table';
  const itemLines = (order.items || [])
    .map((i) => `${i.quantity}x ${i.itemNameSnapshot}`)
    .join(', ');
  const text = `New Order ${order.orderNumber} (${tableLabel}) - ${itemLines}. Total: INR ${Number(
    order.totalAmount
  ).toFixed(2)} (${order.paymentMethod}).`;

  return dispatchWhatsAppNotification({
    eventType: 'NEW_ORDER',
    messageText: text,
    orderId: order.id,
  });
}

export async function notifyPaymentConfirmedWhatsApp(order, payment) {
  const text = `Payment Confirmed: Order ${order.orderNumber} paid INR ${Number(
    payment.amount
  ).toFixed(2)} via ${payment.method}.`;

  return dispatchWhatsAppNotification({
    eventType: 'PAYMENT_CONFIRMED',
    messageText: text,
    orderId: order.id,
  });
}

export async function sendDailySalesSummaryWhatsApp() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date();
  end.setHours(23, 59, 59, 999);

  const [ordersAgg, paidAgg, cancelledCount] = await Promise.all([
    prisma.order.count({
      where: { createdAt: { gte: start, lte: end }, status: { not: 'CANCELLED' } },
    }),
    prisma.payment.aggregate({
      where: { status: 'PAID', paidAt: { gte: start, lte: end } },
      _sum: { amount: true },
    }),
    prisma.order.count({
      where: { createdAt: { gte: start, lte: end }, status: 'CANCELLED' },
    }),
  ]);

  const totalCollected = Number(paidAgg._sum.amount || 0).toFixed(2);
  const dateLabel = start.toISOString().slice(0, 10);
  const text = `Daily Sales Summary (${dateLabel}): Active/Completed Orders: ${ordersAgg}, Cancelled: ${cancelledCount}, Confirmed Revenue: INR ${totalCollected}.`;

  return dispatchWhatsAppNotification({
    eventType: 'DAILY_SALES_SUMMARY',
    messageText: text,
  });
}
