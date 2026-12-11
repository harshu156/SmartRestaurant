import PDFDocument from 'pdfkit';
import { stringify } from 'csv-stringify/sync';
import { prisma } from '../config/database.js';
import { AppError } from '../utils/AppError.js';
import { dispatchWhatsAppNotification, sendDailySalesSummaryWhatsApp } from '../services/whatsappService.js';

function resolveDateRange(from, to) {
  const now = new Date();
  const start = from ? new Date(String(from)) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const end = to ? new Date(String(to)) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  if (to && String(to).length <= 10) {
    end.setHours(23, 59, 59, 999);
  }
  return { start, end };
}

export async function handleGetDashboardMetrics(req, res, next) {
  try {
    const { start, end } = resolveDateRange(req.query.from, req.query.to);

    const [orders, paidPayments, inventoryItems, topOrderItems, feedbackAgg] = await Promise.all([
      prisma.order.findMany({
        where: { createdAt: { gte: start, lte: end } },
        select: {
          id: true,
          status: true,
          paymentStatus: true,
          paymentMethod: true,
          totalAmount: true,
        },
      }),
      prisma.payment.findMany({
        where: {
          status: { in: ['PAID', 'PARTIALLY_REFUNDED'] },
          paidAt: { gte: start, lte: end },
        },
        select: {
          method: true,
          amount: true,
          refundedAmount: true,
        },
      }),
      prisma.inventoryItem.findMany({
        where: { isActive: true },
        orderBy: { currentStock: 'asc' },
      }),
      prisma.orderItem.groupBy({
        by: ['itemNameSnapshot'],
        where: {
          order: {
            createdAt: { gte: start, lte: end },
            status: { not: 'CANCELLED' },
          },
        },
        _sum: { quantity: true, lineTotal: true },
        orderBy: { _sum: { quantity: 'desc' } },
        take: 10,
      }),
      prisma.customerFeedback.aggregate({
        where: { createdAt: { gte: start, lte: end } },
        _avg: { rating: true },
        _count: { id: true },
      }),
    ]);

    const totalOrders = orders.length;
    const pendingOrders = orders.filter((o) =>
      ['PLACED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED'].includes(o.status)
    ).length;
    const completedOrders = orders.filter((o) => o.status === 'COMPLETED').length;
    const cancelledOrders = orders.filter((o) => o.status === 'CANCELLED').length;

    const grossOrderSales = orders
      .filter((o) => o.status !== 'CANCELLED')
      .reduce((sum, o) => sum + Number(o.totalAmount), 0);

    const confirmedCollectedSales = paidPayments.reduce(
      (sum, p) => sum + (Number(p.amount) - Number(p.refundedAmount)),
      0
    );

    const paymentMethodMap = {
      ONLINE: { method: 'ONLINE', count: 0, amount: 0 },
      CASH_AT_TABLE: { method: 'CASH_AT_TABLE', count: 0, amount: 0 },
      CASH_AT_COUNTER: { method: 'CASH_AT_COUNTER', count: 0, amount: 0 },
    };

    for (const p of paidPayments) {
      if (!paymentMethodMap[p.method]) {
        paymentMethodMap[p.method] = { method: p.method, count: 0, amount: 0 };
      }
      paymentMethodMap[p.method].count += 1;
      paymentMethodMap[p.method].amount = Number(
        (paymentMethodMap[p.method].amount + Number(p.amount) - Number(p.refundedAmount)).toFixed(2)
      );
    }

    const lowStockAlerts = inventoryItems
      .filter((item) => Number(item.currentStock) <= Number(item.lowStockThreshold))
      .map((item) => ({
        id: item.id,
        name: item.name,
        unit: item.unit,
        currentStock: Number(item.currentStock),
        lowStockThreshold: Number(item.lowStockThreshold),
      }));

    res.json({
      ok: true,
      data: {
        range: { from: start.toISOString(), to: end.toISOString() },
        salesTotal: Number(confirmedCollectedSales.toFixed(2)),
        grossOrderValue: Number(grossOrderSales.toFixed(2)),
        totalOrders,
        pendingOrders,
        completedOrders,
        cancelledOrders,
        paymentSummary: Object.values(paymentMethodMap),
        popularItems: topOrderItems.map((i) => ({
          name: i.itemNameSnapshot,
          quantity: i._sum.quantity || 0,
          revenue: Number(Number(i._sum.lineTotal || 0).toFixed(2)),
        })),
        lowStockAlerts,
        feedback: {
          averageRating: feedbackAgg._avg.rating ? Number(feedbackAgg._avg.rating.toFixed(2)) : null,
          totalReviews: feedbackAgg._count.id,
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

async function buildReportDataset(type, start, end) {
  if (type === 'sales') {
    const orders = await prisma.order.findMany({
      where: { createdAt: { gte: start, lte: end }, status: { not: 'CANCELLED' } },
      orderBy: { createdAt: 'asc' },
      select: {
        createdAt: true,
        totalAmount: true,
        taxAmount: true,
        paymentStatus: true,
      },
    });

    const byDay = new Map();
    for (const o of orders) {
      const key = o.createdAt.toISOString().slice(0, 10);
      if (!byDay.has(key)) {
        byDay.set(key, { date: key, orderCount: 0, taxTotal: 0, grossSales: 0, paidSales: 0 });
      }
      const bucket = byDay.get(key);
      bucket.orderCount += 1;
      bucket.taxTotal = Number((bucket.taxTotal + Number(o.taxAmount)).toFixed(2));
      bucket.grossSales = Number((bucket.grossSales + Number(o.totalAmount)).toFixed(2));
      if (o.paymentStatus === 'PAID') {
        bucket.paidSales = Number((bucket.paidSales + Number(o.totalAmount)).toFixed(2));
      }
    }

    return Array.from(byDay.values());
  }

  if (type === 'orders') {
    const orders = await prisma.order.findMany({
      where: { createdAt: { gte: start, lte: end } },
      orderBy: { createdAt: 'desc' },
      include: { table: { select: { tableNumber: true } } },
    });

    return orders.map((o) => ({
      orderNumber: o.orderNumber,
      table: o.table?.tableNumber || '-',
      status: o.status,
      paymentMethod: o.paymentMethod,
      paymentStatus: o.paymentStatus,
      subtotal: Number(o.subtotal).toFixed(2),
      taxAmount: Number(o.taxAmount).toFixed(2),
      totalAmount: Number(o.totalAmount).toFixed(2),
      createdAt: o.createdAt.toISOString(),
    }));
  }

  if (type === 'food') {
    const grouped = await prisma.orderItem.groupBy({
      by: ['itemNameSnapshot', 'itemDietarySnapshot'],
      where: {
        order: { createdAt: { gte: start, lte: end }, status: { not: 'CANCELLED' } },
      },
      _sum: { quantity: true, lineTotal: true },
      orderBy: { _sum: { lineTotal: 'desc' } },
    });

    return grouped.map((g) => ({
      itemName: g.itemNameSnapshot,
      dietaryType: g.itemDietarySnapshot,
      quantitySold: g._sum.quantity || 0,
      revenue: Number(g._sum.lineTotal || 0).toFixed(2),
    }));
  }

  if (type === 'inventory') {
    const items = await prisma.inventoryItem.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });
    return items.map((i) => ({
      name: i.name,
      sku: i.sku || '-',
      unit: i.unit,
      currentStock: Number(i.currentStock).toFixed(3),
      lowStockThreshold: Number(i.lowStockThreshold).toFixed(3),
      status: Number(i.currentStock) <= Number(i.lowStockThreshold) ? 'LOW_STOCK' : 'OK',
    }));
  }

  throw new AppError('Invalid report type.', 400, 'INVALID_REPORT_TYPE');
}

export async function handleGetReportData(req, res, next) {
  try {
    const type = String(req.query.type || 'sales');
    const { start, end } = resolveDateRange(req.query.from, req.query.to);
    const rows = await buildReportDataset(type, start, end);
    res.json({ ok: true, data: { type, from: start.toISOString(), to: end.toISOString(), rows } });
  } catch (err) {
    next(err);
  }
}

export async function handleExportReport(req, res, next) {
  try {
    const type = String(req.query.type || 'sales');
    const format = String(req.query.format || 'csv').toLowerCase();
    const { start, end } = resolveDateRange(req.query.from, req.query.to);
    const rows = await buildReportDataset(type, start, end);

    if (format === 'csv') {
      const csv = stringify(rows, { header: true });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="smartrestaurant-${type}-report.csv"`
      );
      return res.send(csv);
    }

    if (format === 'pdf') {
      const settings = await prisma.restaurantSettings.findFirst();
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="smartrestaurant-${type}-report.pdf"`
      );

      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      doc.pipe(res);

      doc.fontSize(18).text(settings?.name || 'Restaurant Report');
      doc.fontSize(11).text(`${type.toUpperCase()} REPORT`);
      doc
        .fontSize(9)
        .fillColor('#555555')
        .text(`Period: ${start.toISOString().slice(0, 10)} to ${end.toISOString().slice(0, 10)}`);
      doc.moveDown();

      if (rows.length === 0) {
        doc.fontSize(11).fillColor('#222222').text('No records found for this period.');
      } else {
        const headers = Object.keys(rows[0]);
        doc.fontSize(9).fillColor('#111111').text(headers.join(' | '));
        doc.moveDown(0.3);
        for (const row of rows) {
          const line = headers.map((h) => String(row[h] ?? '')).join(' | ');
          doc.fontSize(8.5).text(line);
        }
      }

      doc.end();
      return;
    }

    return next(new AppError('Unsupported export format. Use csv or pdf.', 400, 'INVALID_FORMAT'));
  } catch (err) {
    next(err);
  }
}

export async function handleListAuditLogs(req, res, next) {
  try {
    const logs = await prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: Math.min(300, Number(req.query.limit || 100)),
    });
    res.json({ ok: true, data: logs });
  } catch (err) {
    next(err);
  }
}

export async function handleListNotifications(_req, res, next) {
  try {
    const items = await prisma.notification.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ ok: true, data: items });
  } catch (err) {
    next(err);
  }
}

export async function handleTriggerDailySummary(_req, res, next) {
  try {
    const notification = await sendDailySalesSummaryWhatsApp();
    res.json({ ok: true, data: notification });
  } catch (err) {
    next(err);
  }
}

export async function handleRetryNotification(req, res, next) {
  try {
    const existing = await prisma.notification.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return next(new AppError('Notification record not found.', 404, 'NOT_FOUND'));
    }

    const retried = await dispatchWhatsAppNotification({
      eventType: existing.eventType,
      messageText: existing.payload?.messageText || existing.eventType,
      recipientOverride: existing.recipient,
      orderId: existing.orderId,
    });

    res.json({ ok: true, data: retried });
  } catch (err) {
    next(err);
  }
}
