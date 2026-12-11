import { z } from 'zod';
import { createInitialOwner, getSetupStatus } from '../services/authService.js';
import { AUTH_COOKIE_NAME, getAuthCookieOptions } from '../middleware/auth.js';
import { issueCsrfToken } from '../middleware/csrf.js';

export const createInitialOwnerSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(100),
    email: z.string().trim().email('Please enter a valid email address.').max(150),
    phone: z.string().trim().min(7).max(20).optional().or(z.literal('')),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters.')
      .max(128)
      .regex(/[A-Z]/, 'Password must contain at least one uppercase letter.')
      .regex(/[a-z]/, 'Password must contain at least one lowercase letter.')
      .regex(/[0-9]/, 'Password must contain at least one number.'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export async function handleGetSetupStatus(_req, res, next) {
  try {
    const status = await getSetupStatus();
    res.json({ ok: true, data: status });
  } catch (err) {
    next(err);
  }
}

export async function handleCreateInitialOwner(req, res, next) {
  try {
    const { user, token } = await createInitialOwner(req.body, req);
    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
    const csrfToken = issueCsrfToken(res);
    res.status(201).json({
      ok: true,
      message: 'Owner account created successfully.',
      data: { user, csrfToken },
    });
  } catch (err) {
    next(err);
  }
}
