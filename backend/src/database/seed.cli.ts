import { closeRedis, waitForRedis } from '../cache/redis';
import { AppDataSource } from './data-source';
import { seedDatabase } from './seed';

async function main(): Promise<void> {
  const resetProducts = process.argv.includes('--reset-products');

  // Needed to drop cached catalog pages when products are (re)created.
  if (!(await waitForRedis(3_000))) {
    console.warn(`Redis is not reachable: cached catalog pages expire on their own (TTL).`);
  }
  await AppDataSource.initialize();
  try {
    await AppDataSource.runMigrations();
    const result = await seedDatabase(AppDataSource, { resetProducts });
    console.log('Seed finished:', result);
  } finally {
    await Promise.allSettled([AppDataSource.destroy(), closeRedis()]);
  }
}

main().catch((error: unknown) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
