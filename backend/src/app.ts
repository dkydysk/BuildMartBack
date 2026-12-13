import path from 'node:path';
import express, { type Express } from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { isProduction, isTest } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { apiRouter } from './routes';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  // Render (and most PaaS) terminate TLS on a proxy in front of the container.
  app.set('trust proxy', 1);

  // Product images under /static are embedded by the storefront from another origin.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(express.json({ limit: '100kb' }));
  if (!isTest) app.use(morgan(isProduction ? 'combined' : 'dev'));

  app.get('/', (_req, res) => {
    res.json({ name: 'BuildMart API', health: '/api/health' });
  });

  // Local fallback for product images when Cloudinary is not configured.
  app.use('/static', express.static(path.resolve(__dirname, '../assets'), { maxAge: '7d' }));
  app.use('/api', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
