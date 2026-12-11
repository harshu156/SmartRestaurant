import { AppError } from '../utils/AppError.js';

export function validateRequest(schemas) {
  return (req, _res, next) => {
    try {
      if (schemas.params) {
        req.params = schemas.params.parse(req.params);
      }
      if (schemas.query) {
        req.query = schemas.query.parse(req.query);
      }
      if (schemas.body) {
        req.body = schemas.body.parse(req.body);
      }
      next();
    } catch (err) {
      if (err?.name === 'ZodError') {
        const fieldErrors = err.errors.map((e) => ({
          path: e.path.join('.'),
          message: e.message,
        }));
        return next(new AppError('Validation failed.', 400, 'VALIDATION_ERROR', fieldErrors));
      }
      next(err);
    }
  };
}
