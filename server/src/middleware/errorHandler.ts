import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils';
import { env } from '../config/env';
import { formatErrorForLog, redactSensitiveText } from '../utils/redact';

const DATABASE_UNAVAILABLE_ERRORS = new Set([
  'MongoNetworkError',
  'MongoNetworkTimeoutError',
  'MongoServerSelectionError',
  'MongooseServerSelectionError',
  'MongoNotConnectedError',
  'MongoPoolClearedError',
  'MongoTimeoutError',
]);

const isDatabaseUnavailableError = (err: Error): boolean => {
  const candidate = err as Error & { code?: unknown };
  if (DATABASE_UNAVAILABLE_ERRORS.has(err.name)) {
    return true;
  }
  if (
    err.name === 'MongooseError' &&
    /buffering timed out|connection .*(closed|disconnected)/i.test(err.message)
  ) {
    return true;
  }
  return typeof candidate.code === 'string' && candidate.code === 'ECONNREFUSED';
};

export const errorHandler = (
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
      data: null,
    });
    return;
  }

  // Request body parsing errors
  const bodyParserError = err as Error & { type?: string; status?: number };
  if (bodyParserError.type === 'entity.too.large') {
    res.status(413).json({
      success: false,
      message: 'Request payload too large',
      data: null,
    });
    return;
  }
  if (err instanceof SyntaxError && bodyParserError.status === 400 && 'body' in err) {
    res.status(400).json({
      success: false,
      message: 'Invalid JSON payload',
      data: null,
    });
    return;
  }

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    res.status(400).json({
      success: false,
      message: err.message,
      data: null,
    });
    return;
  }

  // Mongoose duplicate key error
  if (err.name === 'MongoServerError' && (err as unknown as Record<string, unknown>).code === 11000) {
    res.status(409).json({
      success: false,
      message: 'Duplicate field value entered',
      data: null,
    });
    return;
  }

  // Mongoose cast error (invalid ObjectId)
  if (err.name === 'CastError') {
    res.status(400).json({
      success: false,
      message: 'Invalid resource ID',
      data: null,
    });
    return;
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    res.status(401).json({
      success: false,
      message: 'Invalid token',
      data: null,
    });
    return;
  }

  if (err.name === 'TokenExpiredError') {
    res.status(401).json({
      success: false,
      message: 'Token expired',
      data: null,
    });
    return;
  }

  // Database connectivity problems should be logged with safe diagnostics and reported generically.
  if (isDatabaseUnavailableError(err)) {
    console.error('Database unavailable:', formatErrorForLog(err));
    res.status(503).json({
      success: false,
      message: 'Service temporarily unavailable',
      data: null,
    });
    return;
  }

  // Fallback
  console.error('Unhandled error:', formatErrorForLog(err));
  res.status(500).json({
    success: false,
    message:
      env.NODE_ENV === 'production'
        ? 'Internal server error'
        : redactSensitiveText(err.message || 'Internal server error'),
    data: null,
  });
};
