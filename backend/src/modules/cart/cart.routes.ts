import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { addCartItemSchema, cartItemIdParamsSchema, updateCartItemSchema } from './cart.schemas';
import * as cartService from './cart.service';

export const cartRouter = Router();

// Personal cart of the authenticated user. Admins inherit customer permissions.
cartRouter.use(authenticate, authorize('customer', 'admin'));

cartRouter.get('/', async (req, res) => {
  res.json(await cartService.getCart(req.user!.id));
});

cartRouter.delete('/', async (req, res) => {
  res.json(await cartService.clearCart(req.user!.id));
});

cartRouter.post('/items', async (req, res) => {
  const input = validate(addCartItemSchema, req.body);
  res.status(201).json(await cartService.addItem(req.user!.id, input));
});

cartRouter.patch('/items/:id', async (req, res) => {
  const { id } = validate(cartItemIdParamsSchema, req.params);
  const { quantity } = validate(updateCartItemSchema, req.body);
  res.json(await cartService.updateItemQuantity(req.user!.id, id, quantity));
});

cartRouter.delete('/items/:id', async (req, res) => {
  const { id } = validate(cartItemIdParamsSchema, req.params);
  res.json(await cartService.removeItem(req.user!.id, id));
});
