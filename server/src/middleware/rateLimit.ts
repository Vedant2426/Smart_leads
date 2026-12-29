import { rateLimit } from 'express-rate-limit';
import { StatusCodes } from 'http-status-codes';

const createAuthRateLimiter = (options: {
  windowMs: number;
  limit: number;
  skipSuccessfulRequests?: boolean;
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
        message: 'Too many authentication attempts. Please try again later.',
        data: null,
      });
    },
  });

export const loginRateLimiter = createAuthRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
});

export const registerRateLimiter = createAuthRateLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 10,
});
