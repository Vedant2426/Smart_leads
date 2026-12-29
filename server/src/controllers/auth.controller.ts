import { Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import { AuthService } from '../services';
import { asyncHandler, sendSuccess } from '../utils';

export class AuthController {
  static register = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const result = await AuthService.register(req.body);
    sendSuccess(res, result, 'User registered successfully', StatusCodes.CREATED);
  });

  static login = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const result = await AuthService.login(req.body);
    sendSuccess(res, result, 'Login successful');
  });

  static getProfile = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    sendSuccess(
      res,
      {
        user: req.user!,
      },
      'Profile retrieved successfully'
    );
  });
}
