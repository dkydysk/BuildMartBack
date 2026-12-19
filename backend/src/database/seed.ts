import type { DataSource } from 'typeorm';
import { invalidateCatalogCache } from '../cache/catalog-cache';
import { env } from '../config/env';
import { Product } from '../entities/product.entity';
import { PromoCode } from '../entities/promo-code.entity';
import { User } from '../entities/user.entity';
import { hashPassword } from '../modules/auth/password';
import { SEED_PRODUCTS, SEED_PROMO_CODES } from './seed-data';
import { resolveSeedProductImages } from './seed-images';

export interface SeedOptions {
  /** Wipe the catalog (and cart items referencing it) before seeding products again. */
  resetProducts?: boolean;
}

export interface SeedResult {
  adminCreated: boolean;
  promoCodesCreated: number;
  productsCreated: number;
}

// Arbitrary constant; serializes concurrent seeders (e.g. several instances booting at once).
const SEED_LOCK_KEY = 4_242_001;

/**
 * Idempotent seed: creates the admin account, promo codes and the demo catalog.
 * Existing rows are never overwritten, so it is safe to run on every start.
 */
export async function seedDatabase(dataSource: DataSource, options: SeedOptions = {}): Promise<SeedResult> {
  const needsProducts =
    options.resetProducts || (await dataSource.getRepository(Product).count({ withDeleted: true })) === 0;

  // Resolve (and possibly upload) images before opening the transaction: network I/O
  // must not hold database locks.
  const images = new Map<string, string[]>();
  if (needsProducts) {
    for (const product of SEED_PRODUCTS) {
      images.set(product.key, await resolveSeedProductImages(product.imageFile));
    }
  }

  const passwordHash = await hashPassword(env.ADMIN_PASSWORD);

  const result = await dataSource.transaction(async (manager) => {
    await manager.query('SELECT pg_advisory_xact_lock($1)', [SEED_LOCK_KEY]);

    const result: SeedResult = { adminCreated: false, promoCodesCreated: 0, productsCreated: 0 };

    const adminInsert = await manager
      .createQueryBuilder()
      .insert()
      .into(User)
      .values({ email: env.ADMIN_EMAIL.toLowerCase(), passwordHash, role: 'admin' })
      .orIgnore()
      .execute();
    result.adminCreated = adminInsert.raw.length > 0;

    const promoInsert = await manager
      .createQueryBuilder()
      .insert()
      .into(PromoCode)
      .values(SEED_PROMO_CODES)
      .orIgnore()
      .execute();
    result.promoCodesCreated = promoInsert.raw.length;

    const products = manager.getRepository(Product);
    if (options.resetProducts) {
      await manager.query('TRUNCATE TABLE "products" RESTART IDENTITY CASCADE');
    } else if ((await products.count({ withDeleted: true })) > 0) {
      // The catalog was seeded before (possibly edited by an admin since): leave it alone.
      return result;
    }
    if (images.size === 0) return result;

    const created = await products.save(
      SEED_PRODUCTS.map((seed) =>
        products.create({
          title: seed.title,
          description: seed.description,
          price: seed.price,
          rating: seed.rating,
          discount: seed.discount,
          category: seed.category,
          stockQuantity: seed.stockQuantity,
          specifications: seed.specifications,
          images: images.get(seed.key) ?? [],
          relatedProductIds: [],
        }),
      ),
    );

    const idByKey = new Map(SEED_PRODUCTS.map((seed, index) => [seed.key, created[index].id]));
    for (const [index, seed] of SEED_PRODUCTS.entries()) {
      if (seed.relatedKeys.length === 0) continue;
      await products.update(created[index].id, {
        relatedProductIds: seed.relatedKeys.map((key) => idByKey.get(key)!),
      });
    }

    result.productsCreated = created.length;
    return result;
  });

  // A re-created catalog reuses ids: cached pages from before must not be served.
  if (result.productsCreated > 0) await invalidateCatalogCache();
  return result;
}
