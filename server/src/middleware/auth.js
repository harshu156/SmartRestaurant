import jwt from 'jsonwebtoken';
import { getEnvConfig } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { loadAuthenticatedUser } from '../services/authService.js';
import { resolveEffectivePermissions } from '../services/rbacService.js';

export const AUTH_COOKIE_NAME = 'sr_auth_token';

export function getAuthCookieOptions() {
  const { nodeEnv } = getEnvConfig();
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: nodeEnv === 'production',
    path: '/',
    maxAge: 12 * 60 * 60 * 1000,
  };
}

export async function requireAuth(req, _res, next) {
  try {
    const token = req.cookies?.[AUTH_COOKIE_NAME];
    if (!token) {
      return next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
    }

    const { jwtSecret } = getEnvConfig();
    let decoded;
    try {
      decoded = jwt.verify(token, jwtSecret);
    } catch {
      return next(new AppError('Invalid or expired session.', 401, 'SESSION_EXPIRED'));
    }

    const user = await loadAuthenticatedUser(decoded.sub, decoded.tv);
    if (!user) {
      return next(new AppError('Session is no longer valid.', 401, 'SESSION_REVOKED'));
    }

    req.user = user;
    req.userPermissions = new Set(resolveEffectivePermissions(user));
    next();
  } catch (err) {
    next(err);
  }
}

export function requirePermission(...requiredPermissions) {
  return (req, _res, next) => {
    if (!req.user || !req.userPermissions) {
      return next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
    }

    const hasAll = requiredPermissions.every((perm) => req.userPermissions.has(perm));
    if (!hasAll) {
      return next(
        new AppError(
          'You do not have permission to perform this action.',
          403,
          'FORBIDDEN',
          { requiredPermissions }
        )
      );
    }
    next();
  };
}

export function requireAnyPermission(...permissions) {
  return (req, _res, next) => {
    if (!req.user || !req.userPermissions) {
      return next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
    }

    const hasAny = permissions.some((perm) => req.userPermissions.has(perm));
    if (!hasAny) {
      return next(new AppError('Insufficient permissions.', 403, 'FORBIDDEN'));
    }
    next();
  };
}
