import { logger } from '../utils/logger.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    ok: false,
    code: 'NOT_FOUND',
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || 500;
  let code = err.code || 'INTERNAL_ERROR';
  let message = err.message || 'An unexpected error occurred.';
  let details = err.details || null;

  // Prisma known error codes
  if (err?.code === 'P2002') {
    statusCode = 409;
    code = 'CONFLICT';
    const fields = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : 'record';
    message = `A record with this ${fields} already exists.`;
  } else if (err?.code === 'P2025') {
    statusCode = 404;
    code = 'NOT_FOUND';
    message = 'Requested record was not found.';
  } else if (err?.code === 'P2003') {
    statusCode = 400;
    code = 'REFERENCE_CONSTRAINT';
    message = 'Operation violates a relational reference constraint.';
  } else if (err?.name === 'MulterError') {
    statusCode = 400;
    code = 'UPLOAD_ERROR';
    message = err.message;
  }

  if (statusCode >= 500) {
    logger.error('Unhandled server error', {
      path: req.originalUrl,
      method: req.method,
      error: err.message,
      stack: err.stack,
    });
    if (process.env.NODE_ENV === 'production') {
      message = 'Internal server error.';
      details = null;
    }
  }

  res.status(statusCode).json({
    ok: false,
    code,
    message,
    ...(details ? { details } : {}),
  });
}
