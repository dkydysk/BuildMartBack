import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { AppDataSource } from '../src/database/data-source';
import { bearer, loginAdmin, registerCustomer } from './helpers/auth';
import { closeDatabase, resetDatabase } from './helpers/db';

const app = createApp();
let adminToken: string;
let customerToken: string;

const titles = (res: request.Response) => res.body.items.map((p: { title: string }) => p.title);

const newProduct = (overrides: Record<string, unknown> = {}) => ({
  title: 'Concrete Mixer',
  description: 'Portable electric concrete mixer, 140 liters.',
  price: 299.5,
  rating: 4.2,
  images: ['https://example.com/a.jpg', 'https://example.com/b.jpg', 'https://example.com/c.jpg'],
  stock_quantity: 7,
  category: 'Tools',
  ...overrides,
});

beforeAll(async () => {
  await resetDatabase();
  adminToken = await loginAdmin(app);
  customerToken = (await registerCustomer(app)).token;
});
afterAll(closeDatabase);

describe('GET /api/products', () => {
  it('returns the first page with pagination meta', async () => {
    const res = await request(app).get('/api/products').query({ limit: 4 });

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(4);
    expect(res.body.meta).toEqual({ total_items: 6, total_pages: 2, current_page: 1, limit: 4 });
    expect(res.body.items[0]).toMatchObject({
      id: expect.any(Number),
      price: expect.any(Number),
      rating: expect.any(Number),
      stock_quantity: expect.any(Number),
      images: expect.any(Array),
    });
  });

  it('returns the remaining items on the last page and an empty page beyond it', async () => {
    const last = await request(app).get('/api/products').query({ limit: 4, page: 2 });
    const beyond = await request(app).get('/api/products').query({ limit: 4, page: 3 });

    expect(last.body.items).toHaveLength(2);
    expect(beyond.body.items).toHaveLength(0);
    expect(beyond.body.meta.total_items).toBe(6);
  });

  it('uses defaults page=1 and limit=12', async () => {
    const res = await request(app).get('/api/products');

    expect(res.body.meta).toMatchObject({ current_page: 1, limit: 12 });
  });

  it('searches title and description case-insensitively', async () => {
    const byTitle = await request(app).get('/api/products').query({ search: 'PLYWOOD' });
    const byDescription = await request(app).get('/api/products').query({ search: 'kiln-dried' });

    expect(titles(byTitle)).toEqual(['Plywood Sheets']);
    expect(titles(byDescription)).toEqual(['Premium Lumber Planks']);
  });

  it('treats LIKE wildcards in the search term literally', async () => {
    const res = await request(app).get('/api/products').query({ search: '%' });

    expect(res.body.items).toHaveLength(0);
  });

  it('filters by price range and minimum rating', async () => {
    const price = await request(app).get('/api/products').query({ min_price: 20, max_price: 60, sort_by: 'price' });
    const rating = await request(app).get('/api/products').query({ min_rating: 4.5, sort_by: 'title' });

    expect(titles(price)).toEqual(['Premium Cement Bags', 'Exterior Paint Set', 'Plywood Sheets']);
    expect(titles(rating)).toEqual(['Plywood Sheets', 'Premium Cement Bags', 'Premium Lumber Planks', 'Steel I-Beams']);
  });

  it('filters by category and discount', async () => {
    const category = await request(app).get('/api/products').query({ category: 'Wood & Lumber', sort_by: 'title' });
    const deals = await request(app).get('/api/products').query({ has_discount: 'true' });

    expect(titles(category)).toEqual(['Plywood Sheets', 'Premium Lumber Planks']);
    expect(deals.body.items.every((p: { discount: number }) => p.discount > 0)).toBe(true);
    expect(deals.body.meta.total_items).toBe(4);
  });

  it('sorts by title A-Z / Z-A and price ascending / descending', async () => {
    const az = await request(app).get('/api/products').query({ sort_by: 'title', order: 'asc' });
    const za = await request(app).get('/api/products').query({ sort_by: 'title', order: 'desc' });
    const cheap = await request(app).get('/api/products').query({ sort_by: 'price', order: 'asc' });
    const expensive = await request(app).get('/api/products').query({ sort_by: 'price', order: 'desc' });

    expect(titles(az)).toEqual([...titles(az)].sort((a, b) => a.localeCompare(b)));
    expect(titles(za)).toEqual([...titles(az)].reverse());
    const prices = cheap.body.items.map((p: { price: number }) => p.price);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    expect(expensive.body.items[0].title).toBe('Steel I-Beams');
  });

  it('ignores empty query parameters', async () => {
    const res = await request(app).get('/api/products?search=&min_price=&page=');

    expect(res.status).toBe(200);
    expect(res.body.meta.total_items).toBe(6);
  });

  it.each([
    [{ page: 0 }],
    [{ limit: 0 }],
    [{ limit: 101 }],
    [{ sort_by: 'id' }],
    [{ order: 'up' }],
    [{ min_price: -1 }],
    [{ min_price: 50, max_price: 10 }],
    [{ min_rating: 6 }],
    [{ page: 'abc' }],
  ])('rejects invalid parameters %j', async (query) => {
    const res = await request(app).get('/api/products').query(query);

    expect(res.status).toBe(400);
  });
});

describe('GET /api/products/:id and /categories', () => {
  it('returns a product by id', async () => {
    const list = await request(app).get('/api/products').query({ search: 'Plywood' });
    const res = await request(app).get(`/api/products/${list.body.items[0].id}`);

    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Plywood Sheets');
    expect(res.body.specifications.Grade).toBe('CDX');
  });

  it('keeps technical specifications in the order they were entered', async () => {
    const list = await request(app).get('/api/products').query({ search: 'Plywood' });
    const res = await request(app).get(`/api/products/${list.body.items[0].id}`);

    expect(Object.keys(res.body.specifications)).toEqual(['Dimensions', 'Thickness', 'Grade', 'Plies', 'Exposure', 'Veneer']);
  });

  it('saves a new order of technical specifications', async () => {
    const created = await request(app)
      .post('/api/products')
      .set(bearer(adminToken))
      .send(
        newProduct({
          title: 'Ordered',
          description: 'Product used to check specification order',
          specifications: { Alpha: '1', Beta: '2', Gamma: '3' },
        }),
      )
      .expect(201);

    const updated = await request(app)
      .patch(`/api/products/${created.body.id}`)
      .set(bearer(adminToken))
      .send({ specifications: { Gamma: '3', Alpha: '1', Beta: '2' } })
      .expect(200);
    const reloaded = await request(app).get(`/api/products/${created.body.id}`);

    expect(Object.keys(updated.body.specifications)).toEqual(['Gamma', 'Alpha', 'Beta']);
    expect(Object.keys(reloaded.body.specifications)).toEqual(['Gamma', 'Alpha', 'Beta']);
  });

  it('returns 404 for unknown ids and 400 for invalid or non-canonical ones', async () => {
    expect((await request(app).get('/api/products/999999')).status).toBe(404);
    for (const id of ['abc', '0', '-1', '01', '1.0', '0x1', '99999999999']) {
      expect((await request(app).get(`/api/products/${id}`)).status).toBe(400);
    }
  });

  it('lists categories with product counts', async () => {
    const res = await request(app).get('/api/products/categories');

    expect(res.status).toBe(200);
    expect(res.body).toContainEqual({ name: 'Wood & Lumber', product_count: 2, image: expect.any(String) });
  });
});

describe('admin product management', () => {
  it('requires authentication and the admin role', async () => {
    expect((await request(app).post('/api/products').send(newProduct())).status).toBe(401);
    expect((await request(app).post('/api/products').set(bearer(customerToken)).send(newProduct())).status).toBe(403);
    expect((await request(app).patch('/api/products/1').set(bearer(customerToken)).send({ price: 1 })).status).toBe(403);
    expect((await request(app).delete('/api/products/1').set(bearer(customerToken))).status).toBe(403);
  });

  it('creates, updates and soft-deletes a product', async () => {
    const created = await request(app).post('/api/products').set(bearer(adminToken)).send(newProduct());
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ title: 'Concrete Mixer', price: 299.5, discount: 0, related_product_ids: [] });

    const updated = await request(app)
      .patch(`/api/products/${created.body.id}`)
      .set(bearer(adminToken))
      .send({ price: 279.99, stock_quantity: 3 });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({ price: 279.99, stock_quantity: 3, title: 'Concrete Mixer' });

    const removed = await request(app).delete(`/api/products/${created.body.id}`).set(bearer(adminToken));
    expect(removed.status).toBe(204);

    expect((await request(app).get(`/api/products/${created.body.id}`)).status).toBe(404);
    expect((await request(app).delete(`/api/products/${created.body.id}`).set(bearer(adminToken))).status).toBe(404);
    const search = await request(app).get('/api/products').query({ search: 'Concrete Mixer' });
    expect(search.body.items).toHaveLength(0);
  });

  it('removes a deleted product from related lists', async () => {
    const list = await request(app).get('/api/products').query({ category: 'Wood & Lumber', sort_by: 'title' });
    const [plywood, planks] = list.body.items;
    expect(plywood.related_product_ids).toEqual([planks.id]);

    await request(app).delete(`/api/products/${planks.id}`).set(bearer(adminToken)).expect(204);

    const after = await request(app).get(`/api/products/${plywood.id}`);
    expect(after.body.related_product_ids).toEqual([]);
  });

  it('validates the product payload', async () => {
    const fewImages = await request(app)
      .post('/api/products')
      .set(bearer(adminToken))
      .send(newProduct({ images: ['https://example.com/a.jpg'] }));
    const badPrice = await request(app).post('/api/products').set(bearer(adminToken)).send(newProduct({ price: 10.123 }));
    const badRelated = await request(app)
      .post('/api/products')
      .set(bearer(adminToken))
      .send(newProduct({ related_product_ids: [999999] }));
    const emptyPatch = await request(app).patch('/api/products/1').set(bearer(adminToken)).send({});
    const roundsToZero = await request(app)
      .post('/api/products')
      .set(bearer(adminToken))
      .send(newProduct({ price: 0.000000001 }));

    expect(fewImages.status).toBe(400);
    expect(badPrice.status).toBe(400);
    expect(badRelated.status).toBe(400);
    expect(emptyPatch.status).toBe(400);
    expect(roundsToZero.status).toBe(400);
  });

  it('rejects markup that the storefront would render as HTML', async () => {
    const post = (overrides: Record<string, unknown>) =>
      request(app).post('/api/products').set(bearer(adminToken)).send(newProduct(overrides));

    expect((await post({ title: '<img src=x onerror=alert(1)>' })).status).toBe(400);
    expect((await post({ title: 'Nice" onmouseover="alert(1)' })).status).toBe(400);
    expect((await post({ category: '<b>Tools</b>' })).status).toBe(400);
    expect((await post({ description: 'Great <script>alert(1)</script>' })).status).toBe(400);
    expect((await post({ specifications: { Size: '<svg onload=alert(1)>' } })).status).toBe(400);

    expect((await post({ title: '&lt;img src=x onerror=alert(1)&gt;' })).status).toBe(400);
    expect((await post({ title: '&#60;img src=x&#62;' })).status).toBe(400);
    expect(
      (await post({ images: ['https://x"onerror="alert(1)"/a.jpg', 'https://example.com/b.jpg', 'https://example.com/c.jpg'] }))
        .status,
    ).toBe(400);

    const existing = (await request(app).get('/api/products').query({ limit: 1 })).body.items[0];
    const patch = (body: Record<string, unknown>) =>
      request(app).patch(`/api/products/${existing.id}`).set(bearer(adminToken)).send(body);
    expect((await patch({ title: '<b>Bold</b>' })).status).toBe(400);
    expect((await patch({ specifications: { Size: '<img src=x onerror=alert(1)>' } })).status).toBe(400);

    const ok = await post({
      title: 'Safe Mixer & Pump',
      description: 'Water absorption < 8%, works at 2" depth',
      specifications: { Depth: '2" x 6"' },
      images: ['https://example.com/a"b.jpg', 'https://example.com/b.jpg', 'https://example.com/c.jpg'],
    });
    expect(ok.status).toBe(201);
    expect(ok.body.images[0]).toBe('https://example.com/a%22b.jpg');
  });

  it('returns prices exactly as stored (rounded to cents)', async () => {
    const res = await request(app)
      .post('/api/products')
      .set(bearer(adminToken))
      .send(newProduct({ title: 'Rounded', price: 10.000000001 }));

    expect(res.status).toBe(201);
    expect(res.body.price).toBe(10);
    expect((await request(app).get(`/api/products/${res.body.id}`)).body.price).toBe(10);
  });
});

describe('concurrent product writes', () => {
  it('do not deadlock when products are linked to each other in parallel', async () => {
    const make = (title: string) =>
      request(app)
        .post('/api/products')
        .set(bearer(adminToken))
        .send(newProduct({ title }))
        .then((res) => res.body.id as number);
    const a = await make('Linked A');
    const b = await make('Linked B');

    for (let i = 0; i < 5; i += 1) {
      const results = await Promise.all([
        request(app).patch(`/api/products/${a}`).set(bearer(adminToken)).send({ related_product_ids: [b] }),
        request(app).patch(`/api/products/${b}`).set(bearer(adminToken)).send({ related_product_ids: [a] }),
      ]);
      expect(results.map((res) => res.status)).toEqual([200, 200]);
    }
  });

  it('serialize an update and a delete of related products', async () => {
    const a = (await request(app).post('/api/products').set(bearer(adminToken)).send(newProduct({ title: 'Keep' }))).body.id;
    const b = (await request(app).post('/api/products').set(bearer(adminToken)).send(newProduct({ title: 'Drop' }))).body.id;

    const [patch, del] = await Promise.all([
      request(app).patch(`/api/products/${a}`).set(bearer(adminToken)).send({ related_product_ids: [b] }),
      request(app).delete(`/api/products/${b}`).set(bearer(adminToken)),
    ]);

    expect(del.status).toBe(204);
    // Either the update ran first (and the delete then removed the reference) or it saw b deleted.
    expect([200, 400]).toContain(patch.status);
    expect((await request(app).get(`/api/products/${a}`)).body.related_product_ids).toEqual([]);
  });
});

describe('deleting a product while a reference to it is being added', () => {
  it('retries with the new reference locked and still cleans it up', async () => {
    const create = (title: string) =>
      request(app).post('/api/products').set(bearer(adminToken)).send(newProduct({ title })).then((res) => res.body.id as number);
    const referrer = await create('Referrer');
    const target = await create('Target');

    // A concurrent writer holds both rows and adds the reference only after DELETE took its snapshot.
    const writer = AppDataSource.createQueryRunner();
    await writer.connect();
    await writer.startTransaction();
    await writer.query('SELECT id FROM products WHERE id = ANY($1::int[]) ORDER BY id FOR NO KEY UPDATE', [
      [referrer, target],
    ]);

    const deletion = request(app).delete(`/api/products/${target}`).set(bearer(adminToken)).then((res) => res);
    await new Promise((resolve) => setTimeout(resolve, 300)); // DELETE is now waiting for the lock

    await writer.query('UPDATE products SET related_product_ids = ARRAY[$1::int] WHERE id = $2', [target, referrer]);
    await writer.commitTransaction();
    await writer.release();

    expect((await deletion).status).toBe(204);
    expect((await request(app).get(`/api/products/${referrer}`)).body.related_product_ids).toEqual([]);
  });
});
