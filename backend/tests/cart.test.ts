import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { AppDataSource } from '../src/database/data-source';
import { PromoCode } from '../src/entities/promo-code.entity';
import { bearer, loginAdmin, registerCustomer } from './helpers/auth';
import { closeDatabase, resetDatabase } from './helpers/db';

const app = createApp();
let token: string;
let otherToken: string;
let adminToken: string;
const productIds: Record<string, number> = {};

beforeAll(async () => {
  await resetDatabase();
  token = (await registerCustomer(app)).token;
  otherToken = (await registerCustomer(app)).token;
  adminToken = await loginAdmin(app);

  const list = await request(app).get('/api/products').query({ limit: 100 });
  for (const product of list.body.items) productIds[product.title] = product.id;
});
afterAll(closeDatabase);

describe('cart', () => {
  it('requires authentication', async () => {
    expect((await request(app).get('/api/cart')).status).toBe(401);
    expect((await request(app).post('/api/cart/items').send({ product_id: 1 })).status).toBe(401);
  });

  it('starts empty', async () => {
    const res = await request(app).get('/api/cart').set(bearer(token));

    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([]);
    expect(res.body.summary).toEqual({
      total_quantity: 0,
      subtotal: 0,
      discount_percentage: 0,
      discount_amount: 0,
      total: 0,
    });
  });

  it('adds products and accumulates quantity for the same product', async () => {
    await request(app)
      .post('/api/cart/items')
      .set(bearer(token))
      .send({ product_id: productIds['Exterior Paint Set'], quantity: 2 })
      .expect(201);
    await request(app)
      .post('/api/cart/items')
      .set(bearer(token))
      .send({ product_id: productIds['Exterior Paint Set'] })
      .expect(201);
    const res = await request(app)
      .post('/api/cart/items')
      .set(bearer(token))
      .send({ product_id: productIds['Red Clay Bricks'], quantity: 10 });

    expect(res.status).toBe(201);
    expect(res.body.items).toHaveLength(2);
    expect(res.body.items[0]).toMatchObject({ quantity: 3, unit_price: 45.99, line_total: 137.97 });
    expect(res.body.items[1]).toMatchObject({ quantity: 10, unit_price: 0.89, line_total: 8.9 });
    expect(res.body.summary).toMatchObject({ total_quantity: 13, subtotal: 146.87, total: 146.87 });
  });

  it('updates the quantity of an item', async () => {
    const cart = await request(app).get('/api/cart').set(bearer(token));
    const bricks = cart.body.items.find((i: { product_id: number }) => i.product_id === productIds['Red Clay Bricks']);

    const res = await request(app).patch(`/api/cart/items/${bricks.id}`).set(bearer(token)).send({ quantity: 20 });

    expect(res.status).toBe(200);
    expect(res.body.summary.subtotal).toBe(155.77);
  });

  it('refuses quantities above the available stock', async () => {
    const beams = productIds['Steel I-Beams']; // 25 in stock
    await request(app).post('/api/cart/items').set(bearer(token)).send({ product_id: beams, quantity: 20 }).expect(201);

    const over = await request(app).post('/api/cart/items').set(bearer(token)).send({ product_id: beams, quantity: 6 });
    expect(over.status).toBe(409);

    // The failed request was rolled back: still 20 in the cart.
    const cart = await request(app).get('/api/cart').set(bearer(token));
    const item = cart.body.items.find((i: { product_id: number }) => i.product_id === beams);
    expect(item.quantity).toBe(20);

    const patch = await request(app).patch(`/api/cart/items/${item.id}`).set(bearer(token)).send({ quantity: 26 });
    expect(patch.status).toBe(409);

    await request(app).delete(`/api/cart/items/${item.id}`).set(bearer(token)).expect(200);
  });

  it('caps a cart line at 10000 units for both add and update', async () => {
    const bulk = await request(app)
      .post('/api/products')
      .set(bearer(adminToken))
      .send({
        title: 'Gravel (kg)',
        description: 'Bulk gravel sold by the kilogram',
        price: 0.05,
        images: ['https://example.com/g1.jpg', 'https://example.com/g2.jpg', 'https://example.com/g3.jpg'],
        stock_quantity: 50000,
        category: 'Aggregates',
      })
      .expect(201);

    await request(app).post('/api/cart/items').set(bearer(token)).send({ product_id: bulk.body.id, quantity: 10000 }).expect(201);
    const over = await request(app).post('/api/cart/items').set(bearer(token)).send({ product_id: bulk.body.id, quantity: 1 });
    expect(over.status).toBe(409);

    const cart = await request(app).get('/api/cart').set(bearer(token));
    const line = cart.body.items.find((i: { product_id: number }) => i.product_id === bulk.body.id);
    expect(line.quantity).toBe(10000);
    expect((await request(app).patch(`/api/cart/items/${line.id}`).set(bearer(token)).send({ quantity: 10001 })).status).toBe(400);

    await request(app).delete(`/api/cart/items/${line.id}`).set(bearer(token)).expect(200);
  });

  it('validates input and unknown products', async () => {
    expect((await request(app).post('/api/cart/items').set(bearer(token)).send({ product_id: 999999 })).status).toBe(404);
    expect((await request(app).post('/api/cart/items').set(bearer(token)).send({ product_id: 'x' })).status).toBe(400);
    expect(
      (await request(app).post('/api/cart/items').set(bearer(token)).send({ product_id: 1, quantity: 0 })).status,
    ).toBe(400);
  });

  it('isolates carts between users', async () => {
    const mine = await request(app).get('/api/cart').set(bearer(token));
    const itemId = mine.body.items[0].id;

    const others = await request(app).get('/api/cart').set(bearer(otherToken));
    expect(others.body.items).toEqual([]);
    expect((await request(app).patch(`/api/cart/items/${itemId}`).set(bearer(otherToken)).send({ quantity: 1 })).status).toBe(404);
    expect((await request(app).delete(`/api/cart/items/${itemId}`).set(bearer(otherToken))).status).toBe(404);
  });

  it('applies SAVE10 and calculates the total with a 10% discount', async () => {
    const res = await request(app).post('/api/cart/apply-promo').set(bearer(token)).send({ code: 'save10' });

    expect(res.status).toBe(200);
    expect(res.body.promo_code).toEqual({ code: 'SAVE10', discount_percentage: 10 });
    // subtotal 155.77 -> discount 15.58 (rounded half up in cents) -> total 140.19
    expect(res.body.summary).toMatchObject({
      subtotal: 155.77,
      discount_percentage: 10,
      discount_amount: 15.58,
      total: 140.19,
    });
  });

  it('keeps the promo code on subsequent cart reads and recalculates on changes', async () => {
    const cart = await request(app).get('/api/cart').set(bearer(token));
    expect(cart.body.promo_code.code).toBe('SAVE10');

    const paint = cart.body.items.find((i: { product_id: number }) => i.product_id === productIds['Exterior Paint Set']);
    const res = await request(app).delete(`/api/cart/items/${paint.id}`).set(bearer(token));
    expect(res.body.summary).toMatchObject({ subtotal: 17.8, discount_amount: 1.78, total: 16.02 });
  });

  it('rejects unknown and inactive promo codes', async () => {
    const unknown = await request(app).post('/api/cart/apply-promo').set(bearer(token)).send({ code: 'NOPE' });
    const inactive = await request(app).post('/api/cart/apply-promo').set(bearer(token)).send({ code: 'WELCOME5' });
    const empty = await request(app).post('/api/cart/apply-promo').set(bearer(token)).send({ code: '' });

    expect(unknown.status).toBe(400);
    expect(inactive.status).toBe(400);
    expect(empty.status).toBe(400);
  });

  it('stops discounting when the applied promo code is deactivated', async () => {
    await AppDataSource.getRepository(PromoCode).update({ code: 'SAVE10' }, { isActive: false });
    const cart = await request(app).get('/api/cart').set(bearer(token));
    await AppDataSource.getRepository(PromoCode).update({ code: 'SAVE10' }, { isActive: true });

    expect(cart.body.promo_code).toBeNull();
    expect(cart.body.summary.discount_amount).toBe(0);
  });

  it('removes deleted products from carts', async () => {
    const bricks = productIds['Red Clay Bricks'];
    await request(app).post('/api/cart/items').set(bearer(otherToken)).send({ product_id: bricks }).expect(201);

    await request(app).delete(`/api/products/${bricks}`).set(bearer(adminToken)).expect(204);

    const cart = await request(app).get('/api/cart').set(bearer(otherToken));
    expect(cart.body.items).toEqual([]);
  });

  it('removes the promo code and clears the cart', async () => {
    await request(app).post('/api/cart/items').set(bearer(token)).send({ product_id: productIds['Plywood Sheets'] });

    const noPromo = await request(app).delete('/api/cart/promo').set(bearer(token));
    expect(noPromo.body.promo_code).toBeNull();

    await request(app).post('/api/cart/apply-promo').set(bearer(token)).send({ code: 'SAVE10' });
    const cleared = await request(app).delete('/api/cart').set(bearer(token));
    expect(cleared.status).toBe(200);
    expect(cleared.body.items).toEqual([]);
    expect(cleared.body.promo_code).toBeNull();
  });
});

describe('GET /api/promo-codes/:code', () => {
  it('returns an active promo code without authentication', async () => {
    const res = await request(app).get('/api/promo-codes/save10');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ code: 'SAVE10', discount_percentage: 10 });
  });

  it('is rate limited to prevent enumerating codes', async () => {
    const res = await request(app).get('/api/promo-codes/SAVE10');

    expect(res.headers['ratelimit-policy']).toBeDefined();
  });

  it('returns 404 for unknown or inactive codes', async () => {
    expect((await request(app).get('/api/promo-codes/NOPE')).status).toBe(404);
    expect((await request(app).get('/api/promo-codes/WELCOME5')).status).toBe(404);
  });
});
