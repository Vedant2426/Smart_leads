import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import { USER_ROLES } from '../constants';
import { authenticate, validate } from '../middleware';
import { demoRateLimiter } from '../middleware/rateLimit';
import { DemoService } from '../services/demo.service';
import { asyncHandler, sendError, sendSuccess } from '../utils';

const router = Router();
const start = z.object({
  body: z.object({ role: z.enum([USER_ROLES.ADMIN, USER_ROLES.SALES]) }).strict(),
  query: z.object({}).strict(),
});

router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.post('/start', (_req, res, next) => {
  if (!env.DEMO_ENABLED) return sendError(res, 'Demos are disabled', 503);
  next();
}, demoRateLimiter, validate(start), asyncHandler(async (req, res) => {
  try {
    sendSuccess(res, await DemoService.start(req.body.role), 'Demo started', 201);
  } catch (error) {
    res.set('Retry-After', '60');
    throw error;
  }
}));

router.post('/end', authenticate, validate(z.object({
  body: z.object({}).strict().optional(), query: z.object({}).strict(),
})), asyncHandler(async (req, res) => {
  await DemoService.end(req.user!);
  sendSuccess(res, null, 'Demo ended');
}));

export default router;
