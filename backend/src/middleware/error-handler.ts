import type { ErrorRequestHandler, RequestHandler } from 'express';
import { MulterError } from 'multer';
import { HttpError } from '../utils/http-error';

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(HttpError.notFound(`Route ${req.method} ${req.path} not found`));
};

interface ExposableError {
  status?: number;
  statusCode?: number;
  expose?: boolean;
  message?: string;
}

function toHttpError(err: unknown): HttpError | null {
  if (err instanceof HttpError) return err;

  if (err instanceof MulterError) {
    return err.code === 'LIMIT_FILE_SIZE'
      ? new HttpError(413, 'File is too large')
      : HttpError.badRequest(`Upload rejected: ${err.message}`);
  }

  // Errors created by body-parser / http-errors (malformed JSON, payload too large, ...)
  const candidate = err as ExposableError;
  const status = candidate?.status ?? candidate?.statusCode;
  if (typeof status === 'number' && status >= 400 && status < 500 && candidate.expose) {
    return new HttpError(status, candidate.message ?? 'Bad request');
  }

  return null;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const httpError = toHttpError(err);

  if (!httpError) {
    console.error(err);
    res.status(500).json({ error: { status: 500, message: 'Internal server error' } });
    return;
  }

  res.status(httpError.status).json({
    error: {
      status: httpError.status,
      message: httpError.message,
      ...(httpError.details ? { details: httpError.details } : {}),
    },
  });
};
