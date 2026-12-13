import path from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import { corsOptions } from './config/cors';
import { env, isProduction, isTest } from './config/env';
import { openApiDocument } from './docs/openapi';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { apiRouter } from './routes';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  // Render terminates TLS on a proxy in front of the container (TRUST_PROXY=1 there).
  app.set('trust proxy', env.TRUST_PROXY);

  // Product images under /static are embedded by the storefront from another origin.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  // The storefront is hosted on another origin and calls the API from the browser.
  app.use(cors(corsOptions));
  app.use(express.json({ limit: '100kb' }));
  if (!isTest) app.use(morgan(isProduction ? 'combined' : 'dev'));

  app.get('/', (_req, res) => {
    res.json({ name: 'BuildMart API', docs: '/api/docs', health: '/api/health' });
  });

  // Interactive documentation (Swagger UI) and the raw OpenAPI document.
  app.get('/api/docs.json', (_req, res) => {
    res.json(openApiDocument);
  });
  app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument, {
      customSiteTitle: 'BuildMart API docs',
      swaggerOptions: { persistAuthorization: true },
    }),
  );

  // Local fallback for product images when Cloudinary is not configured.
  app.use('/static', express.static(path.resolve(__dirname, '../assets'), { maxAge: '7d' }));
  app.use('/api', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
