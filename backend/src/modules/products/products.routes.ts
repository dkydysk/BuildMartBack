import { Router } from 'express';
import { cached, canonicalQueryString } from '../../cache/catalog-cache';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import {
  createProductSchema,
  listProductsQuerySchema,
  productIdParamsSchema,
  updateProductSchema,
} from './products.schemas';
import * as productsService from './products.service';

export const productsRouter = Router();

const adminOnly = [authenticate, authorize('admin')];

// X-Cache shows whether Redis answered (HIT) or PostgreSQL (MISS). no-cache makes browsers
// re-check every time, so after an admin change nobody sees an old copy from the browser cache.
const cacheHeaders = (cache: string) => ({ 'X-Cache': cache, 'Cache-Control': 'no-cache' });

// The catalog is public: guests and customers can browse, search and filter.
productsRouter.get('/', async (req, res) => {
  const query = validate(listProductsQuerySchema, req.query);
  // Cache key is derived from the normalized query string.
  const { value, cache } = await cached(`products?${canonicalQueryString(query)}`, () =>
    productsService.listProducts(query),
  );
  res.set(cacheHeaders(cache)).json(value);
});

productsRouter.get('/categories', async (_req, res) => {
  const { value, cache } = await cached('products/categories', () => productsService.listCategories());
  res.set(cacheHeaders(cache)).json(value);
});

productsRouter.get('/:id', async (req, res) => {
  const { id } = validate(productIdParamsSchema, req.params);
  const { value, cache } = await cached(`products/${id}`, () => productsService.getProduct(id));
  res.set(cacheHeaders(cache)).json(value);
});

productsRouter.post('/', ...adminOnly, async (req, res) => {
  const input = validate(createProductSchema, req.body);
  res.status(201).json(await productsService.createProduct(input));
});

productsRouter.patch('/:id', ...adminOnly, async (req, res) => {
  const { id } = validate(productIdParamsSchema, req.params);
  const input = validate(updateProductSchema, req.body);
  res.json(await productsService.updateProduct(id, input));
});

productsRouter.delete('/:id', ...adminOnly, async (req, res) => {
  const { id } = validate(productIdParamsSchema, req.params);
  await productsService.deleteProduct(id);
  res.status(204).end();
});
