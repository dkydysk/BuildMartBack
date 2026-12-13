import { Router } from 'express';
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

  res.status(database === 'up' ? 200 : 503).json({
    status: database === 'up' ? 'ok' : 'error',
    uptime: Math.round(process.uptime()),
    services: { database },
  });
});
