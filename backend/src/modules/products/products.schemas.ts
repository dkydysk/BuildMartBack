import { z } from 'zod';
import { idParam, MAX_INT } from '../../utils/id-param';

export const PRODUCT_SORT_FIELDS = ['price', 'title', 'rating', 'created_at'] as const;
export const SORT_ORDERS = ['asc', 'desc'] as const;
export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 12;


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

export const productIdParamsSchema = z.object({ id: idParam });

const hasAtMostTwoDecimals = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;

// The storefront renders product data into HTML (text and attributes). Rejecting markup at
// the API keeps admin-entered values from turning into stored XSS on the shop pages.
const HTML_TAG = /<[a-z!/?]/i;
const ATTRIBUTE_UNSAFE = /[<>"]/;
// Character references (&lt; &#60; ...) are decoded by the browser inside attributes.
const CHARACTER_REFERENCE = /&(#|[a-z])/i;
// Characters that could end a quoted src attribute; WHATWG URL parsing keeps some of them in hosts.
const URL_UNSAFE = /["'<>`\\\s]/;
const withoutTags = (schema: z.ZodString) => schema.refine((value) => !HTML_TAG.test(value), 'HTML tags are not allowed');
const plainLabel = (schema: z.ZodString) =>
  schema.refine((value) => !ATTRIBUTE_UNSAFE.test(value), 'Must not contain <, > or " characters');

const productFields = {
  title: plainLabel(z.string().trim().min(1).max(200)).refine(
    (value) => !CHARACTER_REFERENCE.test(value),
    'HTML character references (such as &lt;) are not allowed',
  ),
  description: withoutTags(z.string().trim().min(1).max(5000)),
  price: z
    .number()
    .positive()
    .max(99_999_999.99)
    .refine(hasAtMostTwoDecimals, 'Price must have at most 2 decimal places')
    // Store and return exactly what NUMERIC(10,2) holds (10.000000001 -> 10).
    .transform((value) => Math.round(value * 100) / 100)
    .refine((value) => value >= 0.01, 'Price must be at least 0.01'),
  rating: z.number().min(0).max(5),
  images: z
    .array(
      z
        .url({ protocol: /^https?$/ })
        .max(2048)
        // The normalized form percent-encodes quotes in the path, query and fragment...
        .transform((value) => new URL(value).href)
        // ...but not in the host, so anything that could break out of src="..." is refused.
        .refine((value) => !URL_UNSAFE.test(value), 'URL contains characters that are not allowed'),
    )
    .min(3, 'At least 3 images are required for the product gallery')
    .max(20),
  stock_quantity: z.number().int().min(0).max(1_000_000),
  category: plainLabel(z.string().trim().min(1).max(100)),
  discount: z.number().int().min(0).max(100),
  specifications: z
    .record(withoutTags(z.string().trim().min(1).max(100)), withoutTags(z.string().max(500)))
    .refine((value) => Object.keys(value).length <= 50, 'At most 50 specification entries are allowed'),
  related_product_ids: z.array(z.number().int().positive().max(MAX_INT)).max(20),
};

export const createProductSchema = z.object({
  ...productFields,
  rating: productFields.rating.default(0),
  stock_quantity: productFields.stock_quantity.default(0),
  discount: productFields.discount.default(0),
  specifications: productFields.specifications.default({}),
  related_product_ids: productFields.related_product_ids.default([]),
});

export const updateProductSchema = z
  .object(productFields)
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update');

export type CreateProductInput = z.output<typeof createProductSchema>;
export type UpdateProductInput = z.output<typeof updateProductSchema>;
