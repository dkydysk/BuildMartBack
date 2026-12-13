import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { closeDatabase, resetDatabase } from './helpers/db';

const app = createApp();

beforeAll(resetDatabase);
afterAll(closeDatabase);

describe('GET /api/health', () => {
  it('reports that the API and its database are up', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.services.database).toBe('up');
  });

  it('returns a JSON 404 for unknown routes', async () => {
    const res = await request(app).get('/api/unknown');

    expect(res.status).toBe(404);
    expect(res.body.error.status).toBe(404);
  });

  it('answers malformed URLs and unstorable characters with 400, not 500', async () => {
    expect((await request(app).get('/api/products/%E0')).status).toBe(400);
    expect((await request(app).get('/api/promo-codes/%')).status).toBe(400);
    expect((await request(app).get('/api/products?search=%00')).status).toBe(400);
    expect((await request(app).get('/api/promo-codes/%00')).status).toBe(400);
  });

  it('serves local product images', async () => {
    const res = await request(app).get('/static/products/paint.jpg');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
  });
});
