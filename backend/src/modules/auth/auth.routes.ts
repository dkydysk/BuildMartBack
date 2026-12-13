import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../../config/env';
import { authenticate } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { loginSchema, registerSchema } from './auth.schemas';
import * as authService from './auth.service';

export const authRouter = Router();

// Slows down credential stuffing / brute force against the auth endpoints.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({ error: { status: 429, message: 'Too many requests, please try again later' } });
  },
});

authRouter.post('/register', authLimiter, async (req, res) => {
  const input = validate(registerSchema, req.body);
  res.status(201).json(await authService.register(input));
});

authRouter.post('/login', authLimiter, async (req, res) => {
  const input = validate(loginSchema, req.body);
  res.json(await authService.login(input));
});

authRouter.get('/me', authenticate, async (req, res) => {
  res.json({ user: await authService.getProfile(req.user!.id) });
});
