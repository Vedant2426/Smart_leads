import { Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import { AuthService } from '../services';
import { asyncHandler, sendError, sendSuccess } from '../utils';

export class AuthController {
  static registerWorkspace = asyncHandler(
    async (req: Request, res: Response): Promise<void> => {
      const result = await AuthService.registerWorkspace(req.body);
      sendSuccess(res, result, 'Workspace registered successfully', StatusCodes.CREATED);
    }
  );

  static registerLegacyDisabled = (_req: Request, res: Response): void => {
    sendError(
      res,
      'Direct sales registration is disabled. Create a workspace to register.',
      StatusCodes.GONE
    );
  };

  static login = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const result = await AuthService.login(req.body);
    sendSuccess(res, result, 'Login successful');
  });

  static getProfile = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    sendSuccess(
      res,
      {
        user: req.user!,
        workspace: req.workspace!,
      },
      'Profile retrieved successfully'
    );
  });
}
