import { z } from 'zod';

export const MAX_INT = 2_147_483_647;

/**
 * Positive integer id taken from a URL segment. Only the canonical form is accepted:
 * "12" is valid, while "012", "12.0", "0x0c" or " 12" are rejected instead of being
 * silently coerced (each resource has exactly one URL).
 */
export const idParam = z
  .string()
  .regex(/^[1-9]\d{0,9}$/, 'Must be a positive integer')
  .transform(Number)
  .pipe(z.number().max(MAX_INT));
