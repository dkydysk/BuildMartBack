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

  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));
  if (!isTest) app.use(morgan(isProduction ? 'combined' : 'dev'));

  app.get('/', (_req, res) => {
    res.json({ name: 'BuildMart API', health: '/api/health' });
  });

  app.use('/api', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
