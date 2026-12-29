import { Request, Response, NextFunction } from 'express';

type AsyncHandler<Req extends Request = Request> = (
  req: Req,
  res: Response,
  next: NextFunction
) => Promise<void>;

export const asyncHandler = <Req extends Request = Request>(fn: AsyncHandler<Req>) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req as Req, res, next)).catch(next);
  };
};
