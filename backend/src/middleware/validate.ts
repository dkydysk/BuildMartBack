import type { z } from 'zod';
import { HttpError } from '../utils/http-error';

/**
 * Parses untrusted input (body, query, params) with a zod schema.
 * Throws a 400 HttpError listing every invalid field.
 */
export function validate<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw HttpError.badRequest(
      'Validation failed',
      result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    );
  }
  return result.data;
}
