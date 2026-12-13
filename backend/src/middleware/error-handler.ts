import type { ErrorRequestHandler, RequestHandler } from 'express';
import { MulterError } from 'multer';
import { QueryFailedError } from 'typeorm';
import { HttpError } from '../utils/http-error';

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(HttpError.notFound(`Route ${req.method} ${req.path} not found`));
};

// PostgreSQL rejects text it cannot store, e.g. NUL (\u0000) characters in strings or JSON.
const PG_INVALID_CHARACTER_CODES = new Set(['22021', '22P05']);
// Deadlock / serialization failure: the request was valid, a concurrent one won.
const PG_CONCURRENCY_CODES = new Set(['40P01', '40001']);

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

  if (err instanceof QueryFailedError) {
    const code = (err.driverError as { code?: string } | undefined)?.code ?? '';
    if (PG_INVALID_CHARACTER_CODES.has(code)) {
      return HttpError.badRequest('Request contains characters that cannot be stored');
    }
    if (PG_CONCURRENCY_CODES.has(code)) {
      return HttpError.conflict('The resource was modified concurrently, please retry');
    }
  }

  // Client errors raised by body-parser / router (malformed JSON, payload too large,
  // undecodable %-escapes in the URL, ...). Only messages marked as safe are exposed.
  const candidate = err as ExposableError;
  const status = candidate?.status ?? candidate?.statusCode;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return new HttpError(status, candidate.expose && candidate.message ? candidate.message : 'Malformed request');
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
