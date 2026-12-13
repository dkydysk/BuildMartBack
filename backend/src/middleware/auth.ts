import type { RequestHandler } from 'express';
import type { UserRole } from '../entities/user.entity';
import { resolveUserFromToken } from '../modules/auth/auth.service';
import { HttpError } from '../utils/http-error';

/** Requires a valid `Authorization: Bearer <token>` header and sets `req.user`. */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization;
  const [scheme, token] = header?.split(' ') ?? [];
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    throw HttpError.unauthorized('Missing or malformed Authorization header');
  }

  req.user = await resolveUserFromToken(token);
  next();
};

/** Role-based access control; must run after `authenticate`. */
export function authorize(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw HttpError.unauthorized();
    if (!roles.includes(req.user.role)) throw HttpError.forbidden();
    next();
  };
}
