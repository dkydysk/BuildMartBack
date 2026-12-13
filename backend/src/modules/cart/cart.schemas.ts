import { z } from 'zod';
import { idParam, MAX_INT } from '../../utils/id-param';

const quantity = z.number().int().min(1).max(1000);

export const addCartItemSchema = z.object({
  product_id: z.number().int().positive().max(MAX_INT),
  quantity: quantity.default(1),
});

export const updateCartItemSchema = z.object({ quantity });

export const cartItemIdParamsSchema = z.object({ id: idParam });

export const promoCodeSchema = z.string().trim().min(1).max(50).toUpperCase();

export const applyPromoSchema = z.object({ code: promoCodeSchema });

export type AddCartItemInput = z.output<typeof addCartItemSchema>;
