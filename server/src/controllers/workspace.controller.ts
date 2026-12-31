import { Request, Response } from 'express';
import { WorkspaceService } from '../services';
import { asyncHandler, sendSuccess } from '../utils';

export class WorkspaceController {
  static listMembers = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const members = await WorkspaceService.listMembers(req.user!);
    sendSuccess(res, members, 'Workspace members retrieved successfully');
  });
}
