import { z } from 'zod';
import { idParam, MAX_INT } from '../../utils/id-param';

/** Upper bound for the quantity of one cart line (stock is checked separately). */
export const MAX_LINE_QUANTITY = 10_000;
const quantity = z.number().int().min(1).max(MAX_LINE_QUANTITY);

export const addCartItemSchema = z.object({
  product_id: z.number().int().positive().max(MAX_INT),
  quantity: quantity.default(1),
});

export const updateCartItemSchema = z.object({ quantity });

export const cartItemIdParamsSchema = z.object({ id: idParam });

export const promoCodeSchema = z.string().trim().min(1).max(50).toUpperCase();

export const applyPromoSchema = z.object({ code: promoCodeSchema });

export type AddCartItemInput = z.output<typeof addCartItemSchema>;
