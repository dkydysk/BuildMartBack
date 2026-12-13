import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { authLimiter } from '../../middleware/rate-limit';
import { validate } from '../../middleware/validate';
import { loginSchema, registerSchema } from './auth.schemas';
import * as authService from './auth.service';

export const authRouter = Router();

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
