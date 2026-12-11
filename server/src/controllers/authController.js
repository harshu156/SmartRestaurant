import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../config/database.js';
import { AppError } from '../utils/AppError.js';
import { recordAuditLog } from '../utils/audit.js';
import {
  authenticateUser,
  sanitizeUser,
  signAuthJwt,
} from '../services/authService.js';
import { AUTH_COOKIE_NAME, getAuthCookieOptions } from '../middleware/auth.js';
import { issueCsrfToken } from '../middleware/csrf.js';

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required.'),
  password: z.string().min(1, 'Password is required.'),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.'),
    newPassword: z
      .string()
      .min(8, 'New password must be at least 8 characters.')
      .max(128)
      .regex(/[A-Z]/, 'Password must contain at least one uppercase letter.')
      .regex(/[a-z]/, 'Password must contain at least one lowercase letter.')
      .regex(/[0-9]/, 'Password must contain at least one number.'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'New passwords do not match.',
    path: ['confirmPassword'],
  });

export function handleGetCsrf(_req, res) {
  const csrfToken = issueCsrfToken(res);
  res.json({ ok: true, data: { csrfToken } });
}

export async function handleLogin(req, res, next) {
  try {
    const { user, token } = await authenticateUser(req.body, req);
    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
    const csrfToken = issueCsrfToken(res);
    res.json({
      ok: true,
      data: { user, csrfToken },
    });
  } catch (err) {
    next(err);
  }
}

export async function handleLogout(req, res, next) {
  try {
    if (req.user) {
      await recordAuditLog(prisma, {
        actor: req.user,
        action: 'LOGOUT',
        entityType: 'User',
        entityId: req.user.id,
        req,
      });
    }
    res.clearCookie(AUTH_COOKIE_NAME, { path: '/' });
    res.json({ ok: true, message: 'Logged out successfully.' });
  } catch (err) {
    next(err);
  }
}

export async function handleLogoutAll(req, res, next) {
  try {
    await prisma.user.update({
      where: { id: req.user.id },
      data: { tokenVersion: { increment: 1 } },
    });
    await recordAuditLog(prisma, {
      actor: req.user,
      action: 'LOGOUT_ALL_SESSIONS',
      entityType: 'User',
      entityId: req.user.id,
      req,
    });
    res.clearCookie(AUTH_COOKIE_NAME, { path: '/' });
    res.json({ ok: true, message: 'All active sessions invalidated.' });
  } catch (err) {
    next(err);
  }
}

export function handleMe(req, res) {
  const csrfToken = issueCsrfToken(res);
  res.json({
    ok: true,
    data: {
      user: sanitizeUser(req.user),
      csrfToken,
    },
  });
}

export async function handleChangePassword(req, res, next) {
  try {
    const matches = await bcrypt.compare(req.body.currentPassword, req.user.passwordHash);
    if (!matches) {
      return next(new AppError('Current password is incorrect.', 400, 'INVALID_CURRENT_PASSWORD'));
    }

    const passwordHash = await bcrypt.hash(req.body.newPassword, 12);
    const updatedUser = await prisma.user.update({
      where: { id: req.user.id },
      data: {
        passwordHash,
        tokenVersion: { increment: 1 },
      },
      include: {
        role: {
          include: {
            permissions: { include: { permission: true } },
          },
        },
        permissionOverrides: { include: { permission: true } },
      },
    });

    await recordAuditLog(prisma, {
      actor: updatedUser,
      action: 'PASSWORD_CHANGED',
      entityType: 'User',
      entityId: updatedUser.id,
      req,
    });

    const token = signAuthJwt(updatedUser);
    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
    const csrfToken = issueCsrfToken(res);

    res.json({
      ok: true,
      message: 'Password updated successfully.',
      data: { user: sanitizeUser(updatedUser), csrfToken },
    });
  } catch (err) {
    next(err);
  }
}
