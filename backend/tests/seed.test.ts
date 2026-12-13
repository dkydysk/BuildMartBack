import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppDataSource } from '../src/database/data-source';
import { seedDatabase } from '../src/database/seed';
import { Product } from '../src/entities/product.entity';
import { PromoCode } from '../src/entities/promo-code.entity';
import { User } from '../src/entities/user.entity';
import { closeDatabase, resetDatabase } from './helpers/db';

beforeAll(resetDatabase);
afterAll(closeDatabase);

describe('seedDatabase', () => {
  it('creates the admin, promo codes and the demo catalog', async () => {
    const admin = await AppDataSource.getRepository(User).findOneByOrFail({ email: 'admin@buildmart.local' });
    expect(admin.role).toBe('admin');

    const save10 = await AppDataSource.getRepository(PromoCode).findOneByOrFail({ code: 'SAVE10' });
    expect(save10).toMatchObject({ discountPercentage: 10, isActive: true });

    const products = await AppDataSource.getRepository(Product).find({ order: { id: 'ASC' } });
    expect(products).toHaveLength(6);
    for (const product of products) {
      expect(product.images.length).toBeGreaterThanOrEqual(3);
      expect(typeof product.price).toBe('number');
    }
    const plywood = products.find((p) => p.title === 'Plywood Sheets')!;
    const planks = products.find((p) => p.title === 'Premium Lumber Planks')!;
    expect(plywood.relatedProductIds).toEqual([planks.id]);
  });

  it('is idempotent', async () => {
    const result = await seedDatabase(AppDataSource);

    expect(result).toEqual({ adminCreated: false, promoCodesCreated: 0, productsCreated: 0 });
    expect(await AppDataSource.getRepository(Product).count()).toBe(6);
  });
});
