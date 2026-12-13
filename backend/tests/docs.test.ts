import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

const app = createApp();

describe('API documentation', () => {
  it('serves the OpenAPI document covering every endpoint of the specification', async () => {
    const res = await request(app).get('/api/docs.json');

    expect(res.status).toBe(200);
    expect(res.body.openapi).toMatch(/^3\./);
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining([
        '/api/auth/register',
        '/api/auth/login',
        '/api/products',
        '/api/products/{id}',
        '/api/cart',
        '/api/cart/items',
        '/api/cart/items/{id}',
        '/api/cart/apply-promo',
      ]),
    );
  });

  it('serves Swagger UI', async () => {
    const res = await request(app).get('/api/docs/');

    expect(res.status).toBe(200);
    expect(res.text).toContain('swagger-ui');
  });
});
