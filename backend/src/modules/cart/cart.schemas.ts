import { z } from 'zod';

const MAX_INT = 2_147_483_647;
const quantity = z.number().int().min(1).max(1000);

export const addCartItemSchema = z.object({
  product_id: z.number().int().positive().max(MAX_INT),
  quantity: quantity.default(1),
});

export const updateCartItemSchema = z.object({ quantity });

export const cartItemIdParamsSchema = z.object({
  id: z.coerce.number().int().positive().max(MAX_INT),
});

export const promoCodeSchema = z.string().trim().min(1).max(50).toUpperCase();

export const applyPromoSchema = z.object({ code: promoCodeSchema });

export type AddCartItemInput = z.output<typeof addCartItemSchema>;
