import { Router } from 'express';
import { z } from 'zod';
import { AppDataSource } from '../../database/data-source';
import { PromoCode } from '../../entities/promo-code.entity';
import { promoLimiter } from '../../middleware/rate-limit';
import { validate } from '../../middleware/validate';
import { HttpError } from '../../utils/http-error';
import { promoCodeSchema } from '../cart/cart.schemas';

export const promoCodesRouter = Router();

/**
 * Public lookup used by the storefront to preview a discount before checkout.
 * Applying the code to a cart is done with POST /api/cart/apply-promo.
 */
promoCodesRouter.get('/:code', promoLimiter, async (req, res) => {
  const { code } = validate(z.object({ code: promoCodeSchema }), req.params);
  const promo = await AppDataSource.getRepository(PromoCode).findOneBy({ code, isActive: true });
  if (!promo) throw HttpError.notFound('Promo code is invalid or no longer active');

  res.json({ code: promo.code, discount_percentage: promo.discountPercentage });
});
