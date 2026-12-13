import { Router } from 'express';
import { apiLimiter } from './middleware/rate-limit';
import { authRouter } from './modules/auth/auth.routes';
import { cartRouter } from './modules/cart/cart.routes';
import { healthRouter } from './modules/health/health.routes';
import { mediaRouter } from './modules/media/media.routes';
import { productsRouter } from './modules/products/products.routes';
import { promoCodesRouter } from './modules/promo-codes/promo-codes.routes';

export const apiRouter = Router();

apiRouter.use(apiLimiter);

apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/products', productsRouter);
apiRouter.use('/cart', cartRouter);
apiRouter.use('/promo-codes', promoCodesRouter);
apiRouter.use('/media', mediaRouter);
