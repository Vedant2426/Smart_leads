import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services';
import { asyncHandler, UnauthorizedError, ForbiddenError } from '../utils';
import { IAuthenticatedUser, IWorkspaceSummary } from '../interfaces';
import { UserRole } from '../constants';

// Extend Express Request
declare global {
  namespace Express {
    interface Request {
      user?: IAuthenticatedUser;
      workspace?: IWorkspaceSummary;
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

    let payload;
    try {
      payload = AuthService.verifyToken(token);
    } catch {
      throw new UnauthorizedError('Invalid or expired token');
    }

    // Always resolve the current user, role and workspace membership from the database so
    // deleted users, role changes and unavailable workspaces take effect immediately.
    const context = await AuthService.findAuthenticatedContext(payload.id, payload.demoWorkspaceId);
    if (!context) {
      throw new UnauthorizedError('Invalid or expired token');
    }

    req.user = context.user;
    req.workspace = context.workspace;
    next();
  }
);

// Public account creation remains anonymous; a demo session cannot authorize it.
export const rejectDemoSession = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    let payload;
    try {
      payload = AuthService.verifyToken(header.slice(7).trim());
    } catch {
      return next();
    }
    if (payload.demoWorkspaceId) {
      const context = await AuthService.findAuthenticatedContext(payload.id, payload.demoWorkspaceId);
      if (context?.user.isDemo) throw new ForbiddenError('Unavailable in a demo workspace');
    }
  }
  next();
});

export const authorize = (...roles: UserRole[]) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required');
    }
    if (!req.workspace) {
      throw new UnauthorizedError('Workspace membership is unavailable');
    }
    if (!roles.includes(req.user.role)) {
      throw new ForbiddenError('You do not have permission to perform this action');
    }
    next();
  };
};
