import { Router } from 'express';
import { getRedis } from '../../cache/redis';
import { AppDataSource } from '../../database/data-source';

export const healthRouter = Router();

healthRouter.get('/', async (_req, res) => {
  let database: 'up' | 'down' = 'down';
  try {
    await AppDataSource.query('SELECT 1');
    database = 'up';
  } catch {
    // reported below
  }

  let cache: 'up' | 'down' = 'down';
  try {
    cache = (await getRedis().ping()) === 'PONG' ? 'up' : 'down';
  } catch {
    // The API keeps working without Redis, it just stops caching.
  }

  res.status(database === 'up' ? 200 : 503).json({
    status: database === 'up' ? (cache === 'up' ? 'ok' : 'degraded') : 'error',
    uptime: Math.round(process.uptime()),
    services: { database, cache },
  });
});
