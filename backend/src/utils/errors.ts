import { Request, Response, NextFunction } from 'express';
import { z, ZodTypeAny } from 'zod';

export class AppError extends Error {
  statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
    Error.captureStackTrace(this, this.constructor);
  }
}

type Handler = (req: any, res: Response, next: NextFunction) => unknown;

export const asyncHandler = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

/** Parses `data` with a zod schema and throws a 400 AppError with the first issue on failure. */
export function parse<S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue.path.length ? `${issue.path.join('.')}: ` : '';
    throw new AppError(`${where}${issue.message}`, 400);
  }
  return result.data;
}

export const globalErrorHandler = (err: any, _req: Request, res: Response, _next: NextFunction) => {
  // multer errors (file too large, etc.)
  if (err?.name === 'MulterError') {
    return res.status(400).json({ status: 'error', message: err.message });
  }

  const statusCode = err.statusCode || 500;
  const message = statusCode === 500 ? 'Internal Server Error' : err.message;

  if (statusCode === 500 || process.env.NODE_ENV !== 'test') {
    console.error(`[ERROR] ${statusCode} - ${err.message}`);
    if (statusCode === 500 && err.stack) console.error(err.stack);
  }

  res.status(statusCode).json({ status: 'error', message });
};
