import { AppDataSource } from '../../src/database/data-source';
import { seedDatabase } from '../../src/database/seed';

/** Recreates the schema from migrations and loads the seed data. */
export async function resetDatabase(): Promise<void> {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  await AppDataSource.dropDatabase();
  await AppDataSource.runMigrations();
  await seedDatabase(AppDataSource);
}

export async function closeDatabase(): Promise<void> {
  if (AppDataSource.isInitialized) await AppDataSource.destroy();
}
