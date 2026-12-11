import { prisma } from '../config/database.js';
import { AppError } from '../utils/AppError.js';
import { recordAuditLog } from '../utils/audit.js';
import { verifyTableQrCredentials } from './qrService.js';
import { getResolvedIntegrationCredentials } from './integrationService.js';
import { notifyNewOrderWhatsApp } from './whatsappService.js';

export function serializeOrder(order) {
  if (!order) return null;
  return {
    ...order,
    subtotal: Number(order.subtotal),
    taxRatePercent: Number(order.taxRatePercent),
    taxAmount: Number(order.taxAmount),
    totalAmount: Number(order.totalAmount),
    items: (order.items || []).map((item) => ({
      ...item,
      unitPriceSnapshot: Number(item.unitPriceSnapshot),
      lineTotal: Number(item.lineTotal),
    })),
    payments: (order.payments || []).map((p) => ({
      ...p,
      amount: Number(p.amount),
      refundedAmount: Number(p.refundedAmount),
    })),
  };
}

export function calculateServerOrderTotals(lineItems, settings) {
  const subtotal = lineItems.reduce((sum, item) => sum + item.lineTotal, 0);
  const roundedSubtotal = Number(subtotal.toFixed(2));

  const taxEnabled = settings ? Boolean(settings.taxEnabled) : true;
  const taxRatePercent = taxEnabled && settings ? Number(settings.taxRatePercent) : 0;
  const taxInclusive = settings ? Boolean(settings.taxInclusive) : false;

  let taxAmount = 0;
  let totalAmount = roundedSubtotal;

  if (taxEnabled && taxRatePercent > 0) {
    if (taxInclusive) {
      taxAmount = Number(
        (roundedSubtotal - roundedSubtotal / (1 + taxRatePercent / 100)).toFixed(2)
      );
      totalAmount = roundedSubtotal;
    } else {
      taxAmount = Number(((roundedSubtotal * taxRatePercent) / 100).toFixed(2));
      totalAmount = Number((roundedSubtotal + taxAmount).toFixed(2));
    }
  }

  return {
    subtotal: roundedSubtotal,
    taxRatePercent,
    taxInclusive,
    taxAmount,
    totalAmount,
  };
}

async function generateOrderNumber(tx) {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const datePart = `${y}${m}${d}`;
  const prefix = `ORD-${datePart}-`;

  const startOfDay = new Date(y, now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const countToday = await tx.order.count({
    where: { createdAt: { gte: startOfDay } },
  });

  for (let offset = 1; offset <= 50; offset++) {
    const seq = String(countToday + offset).padStart(4, '0');
    const candidate = `${prefix}${seq}`;
    const exists = await tx.order.findUnique({ where: { orderNumber: candidate } });
    if (!exists) return candidate;
  }

  return `${prefix}${Date.now().toString().slice(-6)}`;
}

export async function placeCustomerOrder({
  token,
  signature,
  idempotencyKey,
  paymentMethod,
  items,
  customerNote,
}) {
  const { table, qrToken } = await verifyTableQrCredentials(token, signature);

  if (paymentMethod === 'ONLINE') {
    const razorpay = await getResolvedIntegrationCredentials('RAZORPAY');
    if (!razorpay.configured) {
      throw new AppError(
        'Online payment is currently not configured by the restaurant. Please select Cash at Table or Cash at Counter.',
        503,
        'INTEGRATION_NOT_CONFIGURED'
      );
    }
  }

  // Idempotency check before starting transaction
  const existingOrder = await prisma.order.findUnique({
    where: { idempotencyKey },
    include: {
      table: true,
      items: true,
      payments: { orderBy: { createdAt: 'desc' } },
      feedback: true,
    },
  });

  if (existingOrder) {
    if (existingOrder.tableId !== table.id) {
      throw new AppError('Idempotency key conflict across tables.', 409, 'IDEMPOTENCY_CONFLICT');
    }
    return { order: serializeOrder(existingOrder), duplicatePrevented: true };
  }

  const createdOrder = await prisma.$transaction(async (tx) => {
    // Advisory lock on idempotencyKey hash to serialize concurrent double-clicks
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${idempotencyKey}))`;

    const existingInsideTx = await tx.order.findUnique({
      where: { idempotencyKey },
      include: {
        table: true,
        items: true,
        payments: { orderBy: { createdAt: 'desc' } },
        feedback: true,
      },
    });
    if (existingInsideTx) {
      return { record: existingInsideTx, duplicatePrevented: true };
    }

    const settings = await tx.restaurantSettings.findFirst();
    if (!settings || !settings.isConfigured) {
      throw new AppError(
        'Restaurant configuration is incomplete. Ordering is temporarily unavailable.',
        503,
        'RESTAURANT_NOT_CONFIGURED'
      );
    }

    const menuItemIds = [...new Set(items.map((i) => i.menuItemId))];
    const dbItems = await tx.menuItem.findMany({
      where: { id: { in: menuItemIds } },
      include: {
        recipeItems: {
          include: { inventoryItem: true },
        },
      },
    });
    const itemMap = new Map(dbItems.map((m) => [m.id, m]));

    const computedLines = [];
    let maxItemPrep = settings.defaultPrepTimeMinutes || 15;
    let totalItemQty = 0;

    for (const reqItem of items) {
      const dbItem = itemMap.get(reqItem.menuItemId);
      if (!dbItem || dbItem.isArchived) {
        throw new AppError('One or more selected menu items no longer exist.', 400, 'ITEM_NOT_FOUND');
      }
      if (!dbItem.isAvailable) {
        throw new AppError(`"${dbItem.name}" is currently unavailable.`, 400, 'ITEM_UNAVAILABLE');
      }

      const unitPrice = Number(dbItem.price);
      const lineTotal = Number((unitPrice * reqItem.quantity).toFixed(2));
      totalItemQty += reqItem.quantity;
      if (dbItem.prepTimeMinutes > maxItemPrep) {
        maxItemPrep = dbItem.prepTimeMinutes;
      }

      computedLines.push({
        dbItem,
        menuItemId: dbItem.id,
        itemNameSnapshot: dbItem.name,
        itemDietarySnapshot: dbItem.dietaryType,
        unitPriceSnapshot: unitPrice.toFixed(2),
        quantity: reqItem.quantity,
        lineTotal,
        lineTotalStr: lineTotal.toFixed(2),
        specialInstructions: reqItem.specialInstructions?.trim() || null,
      });
    }

    const totals = calculateServerOrderTotals(computedLines, settings);
    const activeKitchenQueue = await tx.order.count({
      where: { status: { in: ['PLACED', 'ACCEPTED', 'PREPARING'] } },
    });
    const perItemExtra = Math.max(0, totalItemQty - 1) * (settings.perItemPrepMinutes || 3);
    const queueExtra = Math.min(20, activeKitchenQueue * 2);
    const estimatedPrepMinutes = Math.min(120, maxItemPrep + perItemExtra + queueExtra);

    const orderNumber = await generateOrderNumber(tx);

    const order = await tx.order.create({
      data: {
        orderNumber,
        tableId: table.id,
        qrTokenId: qrToken.id,
        idempotencyKey,
        status: 'PLACED',
        paymentMethod,
        paymentStatus: 'PENDING',
        subtotal: totals.subtotal.toFixed(2),
        taxRatePercent: totals.taxRatePercent.toFixed(2),
        taxInclusive: totals.taxInclusive,
        taxAmount: totals.taxAmount.toFixed(2),
        totalAmount: totals.totalAmount.toFixed(2),
        estimatedPrepMinutes,
        customerNote: customerNote?.trim() || null,
        items: {
          create: computedLines.map((line) => ({
            menuItemId: line.menuItemId,
            itemNameSnapshot: line.itemNameSnapshot,
            itemDietarySnapshot: line.itemDietarySnapshot,
            unitPriceSnapshot: line.unitPriceSnapshot,
            quantity: line.quantity,
            lineTotal: line.lineTotalStr,
            specialInstructions: line.specialInstructions,
          })),
        },
        payments: {
          create: {
            method: paymentMethod,
            status: 'PENDING',
            amount: totals.totalAmount.toFixed(2),
            currency: settings.currency || 'INR',
            gateway: paymentMethod === 'ONLINE' ? 'RAZORPAY' : 'CASH',
          },
        },
      },
      include: {
        table: true,
        items: true,
        payments: { orderBy: { createdAt: 'desc' } },
        feedback: true,
      },
    });

    // Deduct recipe-configured inventory atomically
    for (const line of computedLines) {
      for (const recipe of line.dbItem.recipeItems || []) {
        const needed = Number(recipe.quantityRequired) * line.quantity;
        if (needed <= 0) continue;

        const inv = await tx.inventoryItem.findUnique({ where: { id: recipe.inventoryItemId } });
        if (!inv) continue;

        const prevStock = Number(inv.currentStock);
        if (prevStock < needed) {
          throw new AppError(
            `Insufficient ingredient stock ("${inv.name}") for "${line.dbItem.name}".`,
            400,
            'INSUFFICIENT_INVENTORY'
          );
        }
        const nextStock = Number((prevStock - needed).toFixed(3));

        await tx.inventoryItem.update({
          where: { id: inv.id },
          data: { currentStock: nextStock.toFixed(3) },
        });

        await tx.stockTransaction.create({
          data: {
            inventoryItemId: inv.id,
            type: 'ORDER_CONSUMPTION',
            quantityChange: (-needed).toFixed(3),
            previousStock: prevStock.toFixed(3),
            newStock: nextStock.toFixed(3),
            reason: `Consumed by order ${order.orderNumber} (${line.quantity}x ${line.dbItem.name})`,
            referenceOrderId: order.id,
          },
        });
      }
    }

    await tx.restaurantTable.update({
      where: { id: table.id },
      data: { status: 'OCCUPIED' },
    });

    return { record: order, duplicatePrevented: false };
  });

  const serialized = serializeOrder(createdOrder.record);
  if (!createdOrder.duplicatePrevented) {
    notifyNewOrderWhatsApp(createdOrder.record).catch(() => {});
  }

  return { order: serialized, duplicatePrevented: createdOrder.duplicatePrevented };
}

const VALID_TRANSITIONS = {
  PLACED: ['ACCEPTED', 'PREPARING', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'READY', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['SERVED', 'COMPLETED', 'CANCELLED'],
  SERVED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

export async function transitionOrderStatus(orderId, nextStatus, actor, req) {
  const updated = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order) {
      throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
    }

    const allowed = VALID_TRANSITIONS[order.status] || [];
    if (!allowed.includes(nextStatus)) {
      throw new AppError(
        `Cannot transition order from ${order.status} to ${nextStatus}.`,
        400,
        'INVALID_STATUS_TRANSITION'
      );
    }

    const now = new Date();
    const timestamps = {};
    if (nextStatus === 'ACCEPTED' && !order.acceptedAt) timestamps.acceptedAt = now;
    if (nextStatus === 'PREPARING' && !order.preparingAt) timestamps.preparingAt = now;
    if (nextStatus === 'READY' && !order.readyAt) timestamps.readyAt = now;
    if (nextStatus === 'SERVED' && !order.servedAt) timestamps.servedAt = now;
    if (nextStatus === 'COMPLETED' && !order.completedAt) timestamps.completedAt = now;

    const saved = await tx.order.update({
      where: { id: orderId },
      data: {
        status: nextStatus,
        ...timestamps,
      },
      include: {
        table: true,
        items: true,
        payments: { orderBy: { createdAt: 'desc' } },
        feedback: true,
      },
    });

    if (nextStatus === 'COMPLETED') {
      const remainingActive = await tx.order.count({
        where: {
          tableId: saved.tableId,
          status: { in: ['PLACED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED'] },
        },
      });
      if (remainingActive === 0) {
        await tx.restaurantTable.update({
          where: { id: saved.tableId },
          data: { status: 'AVAILABLE' },
        });
      }
    }

    await recordAuditLog(tx, {
      actor,
      action: 'ORDER_STATUS_UPDATED',
      entityType: 'Order',
      entityId: saved.id,
      req,
      details: { orderNumber: saved.orderNumber, from: order.status, to: nextStatus },
    });

    return saved;
  });

  return serializeOrder(updated);
}

export async function cancelOrderWithReason(orderId, reason, actor, req) {
  const cancelled = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });

    if (!order) {
      throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
    }

    if (['COMPLETED', 'CANCELLED'].includes(order.status)) {
      throw new AppError(`Cannot cancel an order that is already ${order.status}.`, 400, 'INVALID_STATUS');
    }

    // Restore stock consumed by this order, if any
    const consumptions = await tx.stockTransaction.findMany({
      where: { referenceOrderId: order.id, type: 'ORDER_CONSUMPTION' },
    });

    for (const cons of consumptions) {
      const restoreQty = Math.abs(Number(cons.quantityChange));
      if (restoreQty <= 0) continue;
      const inv = await tx.inventoryItem.findUnique({ where: { id: cons.inventoryItemId } });
      if (!inv) continue;

      const prevStock = Number(inv.currentStock);
      const nextStock = Number((prevStock + restoreQty).toFixed(3));
      await tx.inventoryItem.update({
        where: { id: inv.id },
        data: { currentStock: nextStock.toFixed(3) },
      });
      await tx.stockTransaction.create({
        data: {
          inventoryItemId: inv.id,
          type: 'ADJUSTMENT',
          quantityChange: restoreQty.toFixed(3),
          previousStock: prevStock.toFixed(3),
          newStock: nextStock.toFixed(3),
          reason: `Restored from cancelled order ${order.orderNumber}`,
          referenceOrderId: order.id,
          performedById: actor.id,
        },
      });
    }

    const saved = await tx.order.update({
      where: { id: order.id },
      data: {
        status: 'CANCELLED',
        cancellationReason: reason.trim(),
        cancelledById: actor.id,
        cancelledAt: new Date(),
      },
      include: {
        table: true,
        items: true,
        payments: { orderBy: { createdAt: 'desc' } },
        feedback: true,
      },
    });

    const remainingActive = await tx.order.count({
      where: {
        tableId: saved.tableId,
        status: { in: ['PLACED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED'] },
      },
    });
    if (remainingActive === 0) {
      await tx.restaurantTable.update({
        where: { id: saved.tableId },
        data: { status: 'AVAILABLE' },
      });
    }

    await recordAuditLog(tx, {
      actor,
      action: 'ORDER_CANCELLED',
      entityType: 'Order',
      entityId: saved.id,
      req,
      details: { orderNumber: saved.orderNumber, reason: reason.trim() },
    });

    return saved;
  });

  return serializeOrder(cancelled);
}
