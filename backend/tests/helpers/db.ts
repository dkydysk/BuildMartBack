import { closeRedis, getRedis, waitForRedis } from '../../src/cache/redis';
import { AppDataSource } from '../../src/database/data-source';
import { seedDatabase } from '../../src/database/seed';

/** Recreates the schema from migrations, loads the seed data and empties the cache. */
export async function resetDatabase(): Promise<void> {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  await AppDataSource.dropDatabase();
  await AppDataSource.runMigrations();
  await seedDatabase(AppDataSource);

  if (!(await waitForRedis())) throw new Error('Redis is not reachable for tests');
  await getRedis().flushdb();
}

export async function closeDatabase(): Promise<void> {
  if (AppDataSource.isInitialized) await AppDataSource.destroy();
  await closeRedis();
}
