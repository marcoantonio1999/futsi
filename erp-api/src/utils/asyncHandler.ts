import type { Request, Response, NextFunction, RequestHandler } from 'express';

type AsyncRequestHandler = (
  req: Request,
  res: Response,
  next: NextFunction
) => Promise<void>;

export function asyncHandler(fn: AsyncRequestHandler): RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}

export function successResponse<T>(
  res: Response,
  data: T,
  status = 200,
  extra?: Record<string, unknown>
): void {
  res.status(status).json({
    status: 'success',
    ...extra,
    data,
  });
}

export function successList<T>(
  res: Response,
  data: T[],
  extra?: Record<string, unknown>
): void {
  res.status(200).json({
    status: 'success',
    results: data.length,
    ...extra,
    data,
  });
}
