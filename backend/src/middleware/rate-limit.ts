import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env';

function createLimiter(windowMs: number, limit: number) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ error: { status: 429, message: 'Too many requests, please try again later' } });
    },
  });
}

/** Baseline for the whole API: protects PostgreSQL from cache-busting floods. */
export const apiLimiter = createLimiter(60 * 1000, env.API_RATE_LIMIT_MAX);

/** Login / registration: slows down credential stuffing and brute force. */
export const authLimiter = createLimiter(15 * 60 * 1000, env.AUTH_RATE_LIMIT_MAX);

/** Promo code checks: prevents enumerating valid discount codes. */
export const promoLimiter = createLimiter(60 * 1000, env.PROMO_RATE_LIMIT_MAX);
