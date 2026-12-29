import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services';
import { asyncHandler, UnauthorizedError, ForbiddenError } from '../utils';
import { IAuthenticatedUser } from '../interfaces';
import { UserRole } from '../constants';

// Extend Express Request
declare global {
  namespace Express {
    interface Request {
      user?: IAuthenticatedUser;
    }
  }
}

export const authenticate = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedError('No token provided');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedError('No token provided');
    }

    let userId: string;
    try {
      userId = AuthService.verifyToken(token).id;
    } catch {
      throw new UnauthorizedError('Invalid or expired token');
    }

    // Always resolve the user and role from the database so deleted users are rejected
    // and role changes take effect immediately rather than trusting stale token claims.
    const user = await AuthService.findAuthenticatedUser(userId);
    if (!user) {
      throw new UnauthorizedError('Invalid or expired token');
    }

    req.user = user;
    next();
  }
);

export const authorize = (...roles: UserRole[]) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required');
    }
    if (!roles.includes(req.user.role)) {
      throw new ForbiddenError('You do not have permission to perform this action');
    }
    next();
  };
};
