import { Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import { InvitationService } from '../services';
import { AcceptInvitationBody, ValidateInvitationBody } from '../validators';
import { asyncHandler, sendSuccess } from '../utils';

export class InvitationController {
  static create = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const result = await InvitationService.create(req.user!, req.body);
    sendSuccess(res, result, 'Invitation created successfully', StatusCodes.CREATED);
  });

  static list = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const invitations = await InvitationService.list(req.user!);
    sendSuccess(res, invitations, 'Invitations retrieved successfully');
  });

  static revoke = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const invitation = await InvitationService.revoke(req.user!, req.params.id);
    sendSuccess(res, invitation, 'Invitation revoked successfully');
  });

  static validate = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const body = req.body as ValidateInvitationBody;
    const result = await InvitationService.validate(body.token);
    sendSuccess(res, result, 'Invitation is valid');
  });

  static accept = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const body = req.body as AcceptInvitationBody;
    const result = await InvitationService.accept(body);
    sendSuccess(res, result, 'Invitation accepted successfully', StatusCodes.CREATED);
  });
}
