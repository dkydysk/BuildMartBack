import { Router } from 'express';
import { validate } from '../../middleware/validate';
import { listProductsQuerySchema, productIdParamsSchema } from './products.schemas';
import * as productsService from './products.service';

export const productsRouter = Router();

// The catalog is public: guests and customers can browse, search and filter.
productsRouter.get('/', async (req, res) => {
  const query = validate(listProductsQuerySchema, req.query);
  res.json(await productsService.listProducts(query));
});

productsRouter.get('/categories', async (_req, res) => {
  res.json(await productsService.listCategories());
});

productsRouter.get('/:id', async (req, res) => {
  const { id } = validate(productIdParamsSchema, req.params);
  res.json(await productsService.getProduct(id));
});
