import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { parseAllowedOrigins } from '../src/config/cors';

const app = createApp();

describe('CORS', () => {
  it('allows preflight requests from the storefront origins', async () => {
    const res = await request(app)
      .options('/api/cart/items')
      .set('Origin', 'https://storefront.example.com')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type');

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('https://storefront.example.com');
    expect(res.headers['access-control-allow-headers']).toMatch(/Authorization/);
    expect(res.headers['access-control-allow-methods']).toMatch(/PATCH/);
  });

  it('exposes the X-Cache header to browser clients', async () => {
    const res = await request(app).get('/api/docs.json').set('Origin', 'http://localhost:5500');

    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5500');
    expect(res.headers['access-control-expose-headers']).toBe('X-Cache');
  });

  it('does not allow unknown origins', async () => {
    const res = await request(app).get('/api/docs.json').set('Origin', 'https://evil.example.com');

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('parses the origin list', () => {
    expect(parseAllowedOrigins(' http://a.test/ ,https://b.test ')).toEqual(new Set(['http://a.test', 'https://b.test']));
    expect(parseAllowedOrigins('http://a.test,*')).toBe('*');
  });
});
