import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { bearer, loginAdmin, registerCustomer } from './helpers/auth';
import { closeDatabase, resetDatabase } from './helpers/db';

// vi.hoisted / vi.mock run before the imports above: credentials are set before the
// env module is evaluated.
const uploads = vi.hoisted(() => {
  process.env.CLOUDINARY_CLOUD_NAME = 'demo-cloud';
  process.env.CLOUDINARY_API_KEY = 'key';
  process.env.CLOUDINARY_API_SECRET = 'secret';
  return { streamed: [] as Buffer[], seeded: [] as string[] };
});

// Network calls are faked; URL generation uses the real SDK.
vi.mock('cloudinary', async (importOriginal) => {
  const actual = await importOriginal<typeof import('cloudinary')>();
  return {
    ...actual,
    v2: {
      config: actual.v2.config,
      url: actual.v2.url,
      uploader: {
        upload_stream: (options: { folder: string }, callback: (error: unknown, result: unknown) => void) => ({
          end: (buffer: Buffer) => {
            uploads.streamed.push(buffer);
            const id = `${options.folder}/upload-${uploads.streamed.length}`;
            callback(undefined, {
              secure_url: `https://res.cloudinary.com/demo-cloud/image/upload/v1/${id}.jpg`,
              public_id: id,
              width: 800,
              height: 600,
              format: 'jpg',
              bytes: buffer.length,
            });
          },
        }),
        upload: async (_path: string, options: { public_id: string }) => {
          uploads.seeded.push(options.public_id);
          return { public_id: options.public_id, version: 1700000000 };
        },
      },
    },
  };
});

const app = createApp();
let adminToken: string;
let customerToken: string;
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

beforeAll(async () => {
  await resetDatabase();
  adminToken = await loginAdmin(app);
  customerToken = (await registerCustomer(app)).token;
});
afterAll(closeDatabase);

describe('seed with Cloudinary configured', () => {
  it('uploads bundled photos and stores 3 Cloudinary URLs per product', async () => {
    expect(uploads.seeded).toContain('buildmart/products/paint');

    const res = await request(app).get('/api/products').query({ search: 'Exterior Paint' });
    const { images } = res.body.items[0];

    expect(images).toHaveLength(3);
    expect(new Set(images).size).toBe(3);
    for (const url of images) {
      expect(url).toMatch(/^https:\/\/res\.cloudinary\.com\/demo-cloud\/image\/upload\/.+\/buildmart\/products\/paint$/);
      expect(url).toContain('f_auto,q_auto');
    }
  });
});

describe('POST /api/media/images', () => {
  it('is restricted to admins', async () => {
    expect((await request(app).post('/api/media/images').attach('images', jpeg, 'a.jpg')).status).toBe(401);
    expect(
      (await request(app).post('/api/media/images').set(bearer(customerToken)).attach('images', jpeg, 'a.jpg')).status,
    ).toBe(403);
  });

  it('uploads images and returns their URLs', async () => {
    const res = await request(app)
      .post('/api/media/images')
      .set(bearer(adminToken))
      .attach('images', jpeg, { filename: 'a.jpg', contentType: 'image/jpeg' })
      .attach('images', jpeg, { filename: 'b.jpg', contentType: 'image/jpeg' });

    expect(res.status).toBe(201);
    expect(res.body.images).toHaveLength(2);
    expect(res.body.images[0]).toMatchObject({
      url: expect.stringMatching(/^https:\/\/res\.cloudinary\.com\//),
      public_id: expect.stringMatching(/^buildmart\/products\//),
    });
  });

  it('rejects non-image files, empty requests and oversized files', async () => {
    const text = await request(app)
      .post('/api/media/images')
      .set(bearer(adminToken))
      .attach('images', Buffer.from('hello'), { filename: 'a.txt', contentType: 'text/plain' });
    const empty = await request(app).post('/api/media/images').set(bearer(adminToken)).field('x', '1');
    const huge = await request(app)
      .post('/api/media/images')
      .set(bearer(adminToken))
      .attach('images', Buffer.alloc(5 * 1024 * 1024 + 1), { filename: 'big.jpg', contentType: 'image/jpeg' });

    expect(text.status).toBe(400);
    expect(empty.status).toBe(400);
    expect(huge.status).toBe(413);
  });
});
