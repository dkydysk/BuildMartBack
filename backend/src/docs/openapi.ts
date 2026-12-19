import { MAX_LINE_QUANTITY } from '../modules/cart/cart.schemas';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, PRODUCT_SORT_FIELDS } from '../modules/products/products.schemas';

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema: object) => ({ 'application/json': { schema } });
const errorResponse = (description: string) => ({ description, content: json(ref('Error')) });

const responses = {
  BadRequest: errorResponse('Validation failed'),
  Unauthorized: errorResponse('Missing, invalid or expired token'),
  Forbidden: errorResponse('The user role is not allowed to perform this action'),
  NotFound: errorResponse('Resource not found'),
  TooManyRequests: errorResponse('Rate limit exceeded for this client IP'),
  Conflict: errorResponse(
    'Conflict with the current state (duplicate email, not enough stock, concurrent modification — retry the request)',
  ),
};

const idParam = (description: string) => ({
  name: 'id',
  in: 'path',
  required: true,
  description,
  schema: { type: 'integer', minimum: 1 },
});

const productInputProperties = {
  title: {
    type: 'string',
    maxLength: 200,
    description: 'Plain text: <, > and " and HTML character references (&lt;, &#60;) are not allowed',
    example: 'Concrete Mixer',
  },
  description: {
    type: 'string',
    maxLength: 5000,
    description: 'Plain text, HTML tags are not allowed',
    example: 'Portable electric concrete mixer, 140 liters.',
  },
  price: {
    type: 'number',
    minimum: 0.01,
    maximum: 99999999.99,
    description: 'At most 2 decimal places; stored as NUMERIC(10,2)',
    example: 299.99,
  },
  rating: { type: 'number', minimum: 0, maximum: 5, example: 4.5 },
  images: {
    type: 'array',
    minItems: 3,
    items: { type: 'string', format: 'uri' },
    example: [
      'https://res.cloudinary.com/demo/image/upload/mixer-1.jpg',
      'https://res.cloudinary.com/demo/image/upload/mixer-2.jpg',
      'https://res.cloudinary.com/demo/image/upload/mixer-3.jpg',
    ],
  },
  stock_quantity: { type: 'integer', minimum: 0, example: 15 },
  category: { type: 'string', maxLength: 100, description: 'Plain text: <, > and " are not allowed', example: 'Tools' },
  discount: { type: 'integer', minimum: 0, maximum: 100, description: 'Percentage shown on the Deals page', example: 0 },
  specifications: {
    type: 'object',
    additionalProperties: { type: 'string' },
    example: { Capacity: '140 L', Power: '650 W' },
  },
  related_product_ids: { type: 'array', items: { type: 'integer' }, example: [] },
};

export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'BuildMart API',
    version: '1.1.0',
    description:
      'REST API of the BuildMart building materials store: JWT authentication with roles, ' +
      'catalog with database-level search, filtering, sorting and pagination (cached in Redis), ' +
      'shopping cart and promo codes.\n\n' +
      'Demo admin (seed): `admin@buildmart.local` / password from `ADMIN_PASSWORD`. ' +
      'Click **Authorize** and paste the token returned by `/api/auth/login`.\n\n' +
      'Every endpoint is rate limited per client IP (`API_RATE_LIMIT_MAX` per minute) and may answer 429; ' +
      'login/registration and promo code checks have stricter limits. ' +
      'For any request with a JSON body: malformed JSON answers 400, bodies over 100 kB answer 413, ' +
      'and a non-UTF-8 charset or unsupported Content-Encoding answers 415.',
  },
  servers: [{ url: '/', description: 'This server' }],
  tags: [
    { name: 'Auth', description: 'Registration and login (JWT)' },
    { name: 'Products', description: 'Catalog (public) and product management (admin)' },
    { name: 'Cart', description: 'Personal cart of the authenticated user' },
    { name: 'Promo codes', description: 'Public promo code lookup' },
    { name: 'Media', description: 'Product image upload to Cloudinary (admin)' },
    { name: 'System', description: 'Health check' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    responses,
    schemas: {
      Error: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              status: { type: 'integer', example: 400 },
              message: { type: 'string', example: 'Validation failed' },
              details: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { path: { type: 'string' }, message: { type: 'string' } },
                },
              },
            },
          },
        },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          email: { type: 'string', format: 'email' },
          role: { type: 'string', enum: ['customer', 'admin'] },
          created_at: { type: 'string', format: 'date-time' },
        },
      },
      Credentials: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email', example: 'customer@example.com' },
          password: { type: 'string', minLength: 8, example: 'Customer123!' },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email', example: 'admin@buildmart.local' },
          password: { type: 'string', minLength: 1, example: 'Admin12345!' },
        },
      },
      AuthResponse: {
        type: 'object',
        properties: {
          token: { type: 'string' },
          token_type: { type: 'string', example: 'Bearer' },
          expires_in: { type: 'string', example: '1d' },
          user: ref('User'),
        },
      },
      Product: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          ...productInputProperties,
          created_at: { type: 'string', format: 'date-time' },
          updated_at: { type: 'string', format: 'date-time' },
        },
      },
      ProductInput: {
        type: 'object',
        required: ['title', 'description', 'price', 'images', 'category'],
        properties: productInputProperties,
      },
      ProductUpdate: {
        type: 'object',
        minProperties: 1,
        properties: productInputProperties,
      },
      ProductPage: {
        type: 'object',
        properties: {
          items: { type: 'array', items: ref('Product') },
          meta: {
            type: 'object',
            properties: {
              total_items: { type: 'integer', example: 42 },
              total_pages: { type: 'integer', example: 4 },
              current_page: { type: 'integer', example: 1 },
              limit: { type: 'integer', example: 12 },
            },
          },
        },
      },
      Category: {
        type: 'object',
        properties: {
          name: { type: 'string', example: 'Wood & Lumber' },
          product_count: { type: 'integer', example: 2 },
          image: { type: 'string', format: 'uri', nullable: true },
        },
      },
      Cart: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'integer', description: 'Cart item id (used in /api/cart/items/{id})' },
                product_id: { type: 'integer' },
                quantity: { type: 'integer' },
                unit_price: { type: 'number' },
                line_total: { type: 'number' },
                product: {
                  type: 'object',
                  properties: {
                    id: { type: 'integer' },
                    title: { type: 'string' },
                    price: { type: 'number' },
                    images: { type: 'array', items: { type: 'string' } },
                    category: { type: 'string' },
                    stock_quantity: { type: 'integer' },
                  },
                },
              },
            },
          },
          promo_code: {
            type: 'object',
            nullable: true,
            properties: { code: { type: 'string', example: 'SAVE10' }, discount_percentage: { type: 'integer', example: 10 } },
          },
          summary: {
            type: 'object',
            properties: {
              total_quantity: { type: 'integer', example: 3 },
              subtotal: { type: 'number', example: 100 },
              discount_percentage: { type: 'integer', example: 10 },
              discount_amount: { type: 'number', example: 10 },
              total: { type: 'number', example: 90 },
            },
          },
        },
      },
      UploadedImage: {
        type: 'object',
        properties: {
          url: { type: 'string', format: 'uri' },
          public_id: { type: 'string' },
          width: { type: 'integer' },
          height: { type: 'integer' },
          format: { type: 'string' },
          bytes: { type: 'integer' },
        },
      },
    },
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['System'],
        summary: 'Health check (database and cache)',
        responses: {
          200: { description: 'API and database are up (status "degraded" when Redis is down)' },
          503: { description: 'Database is unreachable' },
        },
      },
    },
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a customer account',
        requestBody: { required: true, content: json(ref('Credentials')) },
        responses: {
          201: { description: 'Registered; returns a JWT', content: json(ref('AuthResponse')) },
          400: { $ref: '#/components/responses/BadRequest' },
          409: { $ref: '#/components/responses/Conflict' },
          429: { $ref: '#/components/responses/TooManyRequests' },
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Log in and receive a JWT',
        requestBody: { required: true, content: json(ref('LoginRequest')) },
        responses: {
          200: { description: 'Authenticated', content: json(ref('AuthResponse')) },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          429: { $ref: '#/components/responses/TooManyRequests' },
        },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Current user',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Current user', content: json({ type: 'object', properties: { user: ref('User') } }) },
          401: { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/api/products': {
      get: {
        tags: ['Products'],
        summary: 'List products (search, filters, sorting, pagination)',
        description:
          'All filtering, sorting and pagination happen in PostgreSQL. Responses are cached in Redis ' +
          '(key = normalized query string); see the `X-Cache` response header.',
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          {
            name: 'limit',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: MAX_PAGE_SIZE, default: DEFAULT_PAGE_SIZE },
          },
          {
            name: 'search',
            in: 'query',
            description: 'Case-insensitive substring of the title or description (ILIKE)',
            schema: { type: 'string' },
          },
          { name: 'min_price', in: 'query', schema: { type: 'number', minimum: 0 } },
          { name: 'max_price', in: 'query', schema: { type: 'number', minimum: 0 } },
          { name: 'min_rating', in: 'query', schema: { type: 'number', minimum: 0, maximum: 5 } },
          { name: 'category', in: 'query', description: 'Exact category name', schema: { type: 'string' } },
          {
            name: 'has_discount',
            in: 'query',
            description: 'Only products with (true) or without (false) a deal discount',
            schema: { type: 'boolean' },
          },
          {
            name: 'sort_by',
            in: 'query',
            schema: { type: 'string', enum: [...PRODUCT_SORT_FIELDS], default: 'created_at' },
          },
          {
            name: 'order',
            in: 'query',
            description: 'Defaults to desc for created_at and asc for the other fields',
            schema: { type: 'string', enum: ['asc', 'desc'] },
          },
        ],
        responses: {
          200: {
            description: 'Page of products',
            headers: { 'X-Cache': { schema: { type: 'string', enum: ['HIT', 'MISS'] } } },
            content: json(ref('ProductPage')),
          },
          400: { $ref: '#/components/responses/BadRequest' },
        },
      },
      post: {
        tags: ['Products'],
        summary: 'Create a product (admin)',
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: json(ref('ProductInput')) },
        responses: {
          201: { description: 'Created; catalog cache is invalidated', content: json(ref('Product')) },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { $ref: '#/components/responses/Forbidden' },
          409: { $ref: '#/components/responses/Conflict' },
        },
      },
    },
    '/api/products/categories': {
      get: {
        tags: ['Products'],
        summary: 'Categories with product counts',
        responses: { 200: { description: 'Categories', content: json({ type: 'array', items: ref('Category') }) } },
      },
    },
    '/api/products/{id}': {
      parameters: [idParam('Product id')],
      get: {
        tags: ['Products'],
        summary: 'Get a product',
        responses: {
          200: { description: 'Product', content: json(ref('Product')) },
          400: { $ref: '#/components/responses/BadRequest' },
          404: { $ref: '#/components/responses/NotFound' },
        },
      },
      patch: {
        tags: ['Products'],
        summary: 'Update a product (admin)',
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: json(ref('ProductUpdate')) },
        responses: {
          200: { description: 'Updated; catalog cache is invalidated', content: json(ref('Product')) },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { $ref: '#/components/responses/Forbidden' },
          404: { $ref: '#/components/responses/NotFound' },
          409: { $ref: '#/components/responses/Conflict' },
        },
      },
      delete: {
        tags: ['Products'],
        summary: 'Delete a product (admin, soft delete)',
        description:
          'Sets deleted_at, removes the product from all carts and related lists, and invalidates the catalog cache.',
        security: [{ bearerAuth: [] }],
        responses: {
          204: { description: 'Deleted' },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { $ref: '#/components/responses/Forbidden' },
          404: { $ref: '#/components/responses/NotFound' },
          409: { $ref: '#/components/responses/Conflict' },
        },
      },
    },
    '/api/cart': {
      get: {
        tags: ['Cart'],
        summary: 'Get my cart with totals',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Cart', content: json(ref('Cart')) },
          401: { $ref: '#/components/responses/Unauthorized' },
        },
      },
      delete: {
        tags: ['Cart'],
        summary: 'Empty my cart and remove the promo code',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Empty cart', content: json(ref('Cart')) },
          401: { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/api/cart/items': {
      post: {
        tags: ['Cart'],
        summary: 'Add a product (increments quantity if already in the cart)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: json({
            type: 'object',
            required: ['product_id'],
            properties: {
              product_id: { type: 'integer', example: 1 },
              quantity: { type: 'integer', minimum: 1, maximum: MAX_LINE_QUANTITY, default: 1 },
            },
          }),
        },
        responses: {
          201: { description: 'Updated cart', content: json(ref('Cart')) },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          404: { $ref: '#/components/responses/NotFound' },
          409: { $ref: '#/components/responses/Conflict' },
        },
      },
    },
    '/api/cart/items/{id}': {
      parameters: [idParam('Cart item id')],
      patch: {
        tags: ['Cart'],
        summary: 'Change the quantity of a cart item',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: json({
            type: 'object',
            required: ['quantity'],
            properties: { quantity: { type: 'integer', minimum: 1, maximum: MAX_LINE_QUANTITY } },
          }),
        },
        responses: {
          200: { description: 'Updated cart', content: json(ref('Cart')) },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          404: { $ref: '#/components/responses/NotFound' },
          409: { $ref: '#/components/responses/Conflict' },
        },
      },
      delete: {
        tags: ['Cart'],
        summary: 'Remove an item from the cart',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Updated cart', content: json(ref('Cart')) },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          404: { $ref: '#/components/responses/NotFound' },
        },
      },
    },
    '/api/cart/apply-promo': {
      post: {
        tags: ['Cart'],
        summary: 'Apply a promo code (e.g. SAVE10 = 10% off)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: json({
            type: 'object',
            required: ['code'],
            properties: { code: { type: 'string', maxLength: 50, example: 'SAVE10' } },
          }),
        },
        responses: {
          200: { description: 'Cart with the discount applied to the total', content: json(ref('Cart')) },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          429: { $ref: '#/components/responses/TooManyRequests' },
        },
      },
    },
    '/api/cart/promo': {
      delete: {
        tags: ['Cart'],
        summary: 'Remove the promo code from the cart',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Cart without discount', content: json(ref('Cart')) },
          401: { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/api/promo-codes/{code}': {
      get: {
        tags: ['Promo codes'],
        summary: 'Check whether a promo code is active',
        parameters: [
          { name: 'code', in: 'path', required: true, schema: { type: 'string', maxLength: 50, example: 'SAVE10' } },
        ],
        responses: {
          200: {
            description: 'Active promo code',
            content: json({
              type: 'object',
              properties: { code: { type: 'string' }, discount_percentage: { type: 'integer' } },
            }),
          },
          400: { $ref: '#/components/responses/BadRequest' },
          404: { $ref: '#/components/responses/NotFound' },
          429: { $ref: '#/components/responses/TooManyRequests' },
        },
      },
    },
    '/api/media/images': {
      post: {
        tags: ['Media'],
        summary: 'Upload product images to Cloudinary (admin)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                properties: {
                  images: { type: 'array', items: { type: 'string', format: 'binary' }, maxItems: 10 },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Uploaded images',
            content: json({ type: 'object', properties: { images: { type: 'array', items: ref('UploadedImage') } } }),
          },
          400: { $ref: '#/components/responses/BadRequest' },
          401: { $ref: '#/components/responses/Unauthorized' },
          403: { $ref: '#/components/responses/Forbidden' },
          413: errorResponse('File too large (max 5 MB)'),
          502: errorResponse('Cloudinary rejected or failed the upload'),
          503: errorResponse('Cloudinary is not configured'),
        },
      },
    },
  },
} as const;
