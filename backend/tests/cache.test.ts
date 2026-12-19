import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { getRedis } from '../src/cache/redis';
import { AppDataSource } from '../src/database/data-source';
import { seedDatabase } from '../src/database/seed';
import { bearer, loginAdmin } from './helpers/auth';
import { closeDatabase, resetDatabase } from './helpers/db';

const app = createApp();
let adminToken: string;

const catalogPageKeys = () => getRedis().keys('catalog:pages:*');

beforeAll(async () => {
  await resetDatabase();
  adminToken = await loginAdmin(app);
});
afterAll(closeDatabase);

describe('catalog caching (Redis)', () => {
  it('serves repeated identical queries from the cache', async () => {
    const first = await request(app).get('/api/products?page=1&limit=4&sort_by=price');
    const second = await request(app).get('/api/products?page=1&limit=4&sort_by=price');

    expect(first.headers['x-cache']).toBe('MISS');
    expect(second.headers['x-cache']).toBe('HIT');
    expect(second.headers['cache-control']).toBe('no-cache');
    expect(second.body).toEqual(first.body);
  });

  it('builds the key from the normalized query string', async () => {
    const reordered = await request(app).get('/api/products?sort_by=PRICE&limit=4&page=1');
    const different = await request(app).get('/api/products?page=2&limit=4&sort_by=price');

    expect(reordered.headers['x-cache']).toBe('HIT');
    expect(different.headers['x-cache']).toBe('MISS');

    const keys = await catalogPageKeys();
    expect(keys).toContain('catalog:pages:v0:products?limit=4&order=asc&page=1&sort_by=price');
  });

  it('stores entries with a TTL', async () => {
    const [key] = await catalogPageKeys();
    const ttl = await getRedis().ttl(key);

    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(90);
  });

  it('drops cached pages when a product is created', async () => {
    await request(app).get('/api/products').expect('x-cache', /MISS|HIT/);
    await request(app).get('/api/products').expect('x-cache', 'HIT');

    const created = await request(app)
      .post('/api/products')
      .set(bearer(adminToken))
      .send({
        title: 'Cached Hammer',
        description: 'Claw hammer',
        price: 19.99,
        images: ['https://example.com/1.jpg', 'https://example.com/2.jpg', 'https://example.com/3.jpg'],
        category: 'Tools',
      })
      .expect(201);

    expect(await catalogPageKeys()).toHaveLength(0);
    const after = await request(app).get('/api/products');
    expect(after.headers['x-cache']).toBe('MISS');
    expect(after.body.items.map((p: { id: number }) => p.id)).toContain(created.body.id);
  });

  it('drops cached pages and product details on update and delete', async () => {
    const list = await request(app).get('/api/products').query({ search: 'Cached Hammer' });
    const id = list.body.items[0].id;
    await request(app).get(`/api/products/${id}`);
    expect((await request(app).get(`/api/products/${id}`)).headers['x-cache']).toBe('HIT');

    await request(app).patch(`/api/products/${id}`).set(bearer(adminToken)).send({ price: 9.99 }).expect(200);
    const updated = await request(app).get(`/api/products/${id}`);
    expect(updated.headers['x-cache']).toBe('MISS');
    expect(updated.body.price).toBe(9.99);

    await request(app).get('/api/products').query({ search: 'Cached Hammer' });
    await request(app).delete(`/api/products/${id}`).set(bearer(adminToken)).expect(204);

    const afterDelete = await request(app).get('/api/products').query({ search: 'Cached Hammer' });
    expect(afterDelete.headers['x-cache']).toBe('MISS');
    expect(afterDelete.body.items).toHaveLength(0);
    expect((await request(app).get(`/api/products/${id}`)).status).toBe(404);
  });

  it('drops cached pages when the catalog is re-seeded', async () => {
    await request(app).get('/api/products');
    expect(await catalogPageKeys()).not.toHaveLength(0);

    await seedDatabase(AppDataSource, { resetProducts: true });

    expect(await catalogPageKeys()).toHaveLength(0);
    expect((await request(app).get('/api/products')).headers['x-cache']).toBe('MISS');
  });

  it('caches the categories list too', async () => {
    await request(app).get('/api/products/categories');
    expect((await request(app).get('/api/products/categories')).headers['x-cache']).toBe('HIT');
  });

  it('reports the cache in the health check', async () => {
    const res = await request(app).get('/api/health');

    expect(res.body.services).toEqual({ database: 'up', cache: 'up' });
  });
});
