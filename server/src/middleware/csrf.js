import crypto from 'node:crypto';
import { getEnvConfig } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { safeEqualHex } from '../utils/crypto.js';

export const CSRF_COOKIE_NAME = 'sr_csrf_token';

export function issueCsrfToken(res) {
  const token = crypto.randomBytes(32).toString('hex');
  const { nodeEnv } = getEnvConfig();
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    sameSite: 'lax',
    secure: nodeEnv === 'production',
    path: '/',
    maxAge: 12 * 60 * 60 * 1000,
  });
  return token;
}

export function requireCsrf(req, _res, next) {
  const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);
  if (safeMethods.has(req.method)) {
    return next();
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.get('x-csrf-token');

  if (!cookieToken || !headerToken || !safeEqualHex(cookieToken, headerToken)) {
    return next(new AppError('Invalid or missing CSRF token.', 403, 'CSRF_INVALID'));
  }

  next();
}
