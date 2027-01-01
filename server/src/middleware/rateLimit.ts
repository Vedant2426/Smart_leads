import { rateLimit } from 'express-rate-limit';
import { StatusCodes } from 'http-status-codes';
import { env } from '../config/env';

const createRateLimiter = (options: {
  windowMs: number;
  limit: number;
  skipSuccessfulRequests?: boolean;
  message: string;
}) =>
  rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    skipSuccessfulRequests: options.skipSuccessfulRequests ?? false,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(StatusCodes.TOO_MANY_REQUESTS).json({
        success: false,
        message: options.message,
        data: null,
      });
    },
  });

const authRateLimitMessage = 'Too many authentication attempts. Please try again later.';

export const demoRateLimiter = createRateLimiter({
  windowMs: env.DEMO_RATE_LIMIT_WINDOW_MINUTES * 60_000,
  limit: env.DEMO_RATE_LIMIT_MAX,
  message: 'Too many demo requests. Please try again later.',
});

export const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  message: authRateLimitMessage,
});

export const registerRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  message: authRateLimitMessage,
});

export const invitationValidateRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  skipSuccessfulRequests: true,
  message: 'Too many invitation validation attempts. Please try again later.',
});

export const invitationAcceptRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  message: 'Too many invitation attempts. Please try again later.',
});
