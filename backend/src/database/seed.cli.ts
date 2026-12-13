import { AppDataSource } from './data-source';
import { seedDatabase } from './seed';

async function main(): Promise<void> {
  const resetProducts = process.argv.includes('--reset-products');

  await AppDataSource.initialize();
  try {
    await AppDataSource.runMigrations();
    const result = await seedDatabase(AppDataSource, { resetProducts });
    console.log('Seed finished:', result);
  } finally {
    await AppDataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
