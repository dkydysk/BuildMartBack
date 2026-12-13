import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { bearer, loginAdmin } from './helpers/auth';
import { closeDatabase, resetDatabase } from './helpers/db';

const app = createApp();

beforeAll(resetDatabase);
afterAll(closeDatabase);

describe('POST /api/media/images without Cloudinary credentials', () => {
  it('responds with 503 instead of failing later', async () => {
    const res = await request(app)
      .post('/api/media/images')
      .set(bearer(await loginAdmin(app)))
      .attach('images', Buffer.from([0xff, 0xd8]), { filename: 'a.jpg', contentType: 'image/jpeg' });

    expect(res.status).toBe(503);
  });
});
