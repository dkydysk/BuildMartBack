import { z } from 'zod';

export const PRODUCT_SORT_FIELDS = ['price', 'title', 'rating', 'created_at'] as const;
export const SORT_ORDERS = ['asc', 'desc'] as const;
export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 12;

const MAX_INT = 2_147_483_647;

/** `?search=&min_price=` from HTML forms: treat empty parameters as absent. */
function dropEmptyStrings(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => !(typeof v === 'string' && v.trim() === '')),
  );
}

const lowercaseEnum = <const T extends readonly [string, ...string[]]>(values: T) =>
  z.string().trim().toLowerCase().pipe(z.enum(values));

export const listProductsQuerySchema = z.preprocess(
  dropEmptyStrings,
  z
    .object({
      page: z.coerce.number().int().min(1).max(MAX_INT).default(1),
      limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
      search: z.string().trim().max(100).optional(),
      min_price: z.coerce.number().min(0).optional(),
      max_price: z.coerce.number().min(0).optional(),
      min_rating: z.coerce.number().min(0).max(5).optional(),
      category: z.string().trim().max(100).optional(),
      has_discount: z.stringbool().optional(),
      sort_by: lowercaseEnum(PRODUCT_SORT_FIELDS).default('created_at'),
      order: lowercaseEnum(SORT_ORDERS).optional(),
    })
    .refine((q) => q.min_price === undefined || q.max_price === undefined || q.min_price <= q.max_price, {
      message: 'min_price must be less than or equal to max_price',
      path: ['min_price'],
    })
    .transform((q) => ({
      ...q,
      // Newest first by default; alphabetical / cheapest first for the other fields.
      order: q.order ?? (q.sort_by === 'created_at' ? 'desc' : 'asc'),
    })),
);

export type ListProductsQuery = z.output<typeof listProductsQuerySchema>;

export const productIdParamsSchema = z.object({
  id: z.coerce.number().int().positive().max(MAX_INT),
});
