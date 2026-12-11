import cookie from 'cookie';
import jwt from 'jsonwebtoken';
import { getEnvConfig } from '../config/env.js';
import { prisma } from '../config/database.js';
import { loadAuthenticatedUser } from '../services/authService.js';
import { resolveEffectivePermissions } from '../services/rbacService.js';
import { verifyTableQrCredentials } from '../services/qrService.js';
import { AUTH_COOKIE_NAME } from '../middleware/auth.js';
import { logger } from '../utils/logger.js';

export function registerSocketHandlers(io) {
  io.use(async (socket, next) => {
    try {
      const rawCookie = socket.handshake.headers.cookie || '';
      const parsedCookies = rawCookie ? cookie.parse(rawCookie) : {};
      const token = parsedCookies[AUTH_COOKIE_NAME];

      if (token) {
        const { jwtSecret } = getEnvConfig();
        try {
          const decoded = jwt.verify(token, jwtSecret);
          const user = await loadAuthenticatedUser(decoded.sub, decoded.tv);
          if (user) {
            socket.data.user = user;
            socket.data.permissions = new Set(resolveEffectivePermissions(user));
          }
        } catch {
          // Invalid/expired staff cookie; allow unauthenticated customer socket for verified order tracking
        }
      }
      next();
    } catch (err) {
      logger.error('Socket middleware error', { error: err.message });
      next();
    }
  });

  io.on('connection', (socket) => {
    const perms = socket.data.permissions;
    if (perms) {
      if (perms.has('kitchen:view') || perms.has('orders:read')) {
        socket.join('kitchen');
      }
      if (perms.has('waiter:view') || perms.has('orders:read')) {
        socket.join('waiter');
      }
      if (perms.has('dashboard:view') || perms.has('orders:read')) {
        socket.join('owner');
      }
    }

    socket.on('customer:track-order', async (payload, ack) => {
      try {
        const { orderId, token, signature } = payload || {};
        if (!orderId) {
          return ack?.({ ok: false, message: 'Order ID is required.' });
        }
        const { table } = await verifyTableQrCredentials(token, signature);
        const order = await prisma.order.findUnique({
          where: { id: String(orderId) },
          select: { id: true, tableId: true },
        });
        if (!order || order.tableId !== table.id) {
          return ack?.({ ok: false, message: 'Order does not belong to this table.' });
        }
        socket.join(`order:${order.id}`);
        socket.join(`table:${table.id}`);
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ ok: false, message: err.message });
      }
    });

    socket.on('customer:join-table', async (payload, ack) => {
      try {
        const { token, signature } = payload || {};
        const { table } = await verifyTableQrCredentials(token, signature);
        socket.join(`table:${table.id}`);
        ack?.({ ok: true, tableId: table.id });
      } catch (err) {
        ack?.({ ok: false, message: err.message });
      }
    });
  });
}

export function emitOrderEvent(io, eventName, order) {
  if (!io || !order) return;
  io.to('kitchen').emit(eventName, order);
  io.to('waiter').emit(eventName, order);
  io.to('owner').emit(eventName, order);
  io.to(`order:${order.id}`).emit(eventName, order);
  if (order.tableId) {
    io.to(`table:${order.tableId}`).emit(eventName, order);
  }
}

export function emitWaiterCallEvent(io, eventName, waiterCall) {
  if (!io || !waiterCall) return;
  io.to('waiter').emit(eventName, waiterCall);
  io.to('owner').emit(eventName, waiterCall);
  if (waiterCall.tableId) {
    io.to(`table:${waiterCall.tableId}`).emit(eventName, waiterCall);
  }
}
