import { env } from './config/env';
import { createApp } from './app';
import { closeRedis, waitForRedis } from './cache/redis';
import { AppDataSource } from './database/data-source';
import { seedDatabase } from './database/seed';

async function bootstrap(): Promise<void> {
  // The API also works without Redis (no caching), so a missing cache is not fatal.
  if (!(await waitForRedis())) console.warn('Redis is not reachable yet; starting without cache');

  await AppDataSource.initialize();
  const migrations = await AppDataSource.runMigrations();
  if (migrations.length > 0) {
    console.log(`Applied migrations: ${migrations.map((m) => m.name).join(', ')}`);
  }

  if (env.SEED_ON_START) {
    const result = await seedDatabase(AppDataSource);
    console.log('Seed:', result);
  }

  const app = createApp();
  const server = app.listen(env.PORT, (error?: Error) => {
    if (error) {
      console.error(`Cannot listen on port ${env.PORT}:`, error.message);
      process.exit(1);
    }
    console.log(`BuildMart API listening on port ${env.PORT}`);
  });

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received, shutting down`);
    server.close(async () => {
      await Promise.allSettled([AppDataSource.destroy(), closeRedis()]);
      process.exit(0);
    });
    // Do not hang forever on keep-alive connections.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((error: unknown) => {
  console.error('Failed to start BuildMart API:', error);
  process.exit(1);
});
