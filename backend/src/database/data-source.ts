import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { env } from '../config/env';
import { Cart } from '../entities/cart.entity';
import { CartItem } from '../entities/cart-item.entity';
import { Product } from '../entities/product.entity';
import { PromoCode } from '../entities/promo-code.entity';
import { User } from '../entities/user.entity';
import { InitialSchema1797179884049 } from './migrations/1797179884049-InitialSchema';
import { KeepSpecificationOrder1797650000000 } from './migrations/1797650000000-KeepSpecificationOrder';

export const AppDataSource = new DataSource({
  type: 'postgres',
  url: env.DATABASE_URL,
  // Neon (and most managed Postgres providers) require TLS.
  ssl: env.DB_SSL,
  applicationName: 'buildmart-api',
  // gen_random_uuid() is built into PostgreSQL 13+, so no uuid extension is required.
  uuidExtension: 'pgcrypto',
  // Extensions (pg_trgm) are created by migrations, not on every connection.
  installExtensions: false,
  entities: [User, Product, Cart, CartItem, PromoCode],
  // Listed explicitly so the same config works under tsx, Vitest and compiled JS.
  migrations: [InitialSchema1797179884049, KeepSpecificationOrder1797650000000],
  migrationsTableName: 'migrations',
  // The schema is managed exclusively through migrations.
  synchronize: false,
  logging: env.DB_LOGGING,
});
