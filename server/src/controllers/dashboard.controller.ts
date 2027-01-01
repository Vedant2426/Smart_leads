import { Request, Response } from 'express';
import { DashboardService } from '../services';
import { DashboardOverviewQuery } from '../validators/dashboard.validator';
import { asyncHandler, sendSuccess } from '../utils';

export class DashboardController {
  static overview = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const query = req.query as unknown as DashboardOverviewQuery;
    const overview = await DashboardService.getOverview(req.user!, query.range);
    sendSuccess(res, overview, 'Dashboard overview retrieved successfully');
  });
}
