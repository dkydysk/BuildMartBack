import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { AppDataSource } from '../src/database/data-source';
import { User } from '../src/entities/user.entity';
import { bearer, loginAdmin } from './helpers/auth';
import { closeDatabase, resetDatabase } from './helpers/db';

const app = createApp();

beforeAll(resetDatabase);
afterAll(closeDatabase);

describe('POST /api/auth/register', () => {
  it('creates a customer, hashes the password and returns a JWT', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: '  New.User@Example.com ', password: 'Secret123!' });

    expect(res.status).toBe(201);
    expect(res.body.token_type).toBe('Bearer');
    expect(res.body.user).toMatchObject({ email: 'new.user@example.com', role: 'customer' });
    expect(res.body.user).not.toHaveProperty('password_hash');

    const stored = await AppDataSource.getRepository(User)
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.email = :email', { email: 'new.user@example.com' })
      .getOneOrFail();
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(stored.passwordHash).not.toContain('Secret123!');

    const payload = jwt.decode(res.body.token) as jwt.JwtPayload;
    expect(payload.sub).toBe(stored.id);
    expect(payload.role).toBe('customer');
  });

  it('ignores a role supplied by the client', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'sneaky@example.com', password: 'Secret123!', role: 'admin' });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('customer');
  });

  it('rejects duplicate emails', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'NEW.USER@example.com', password: 'Another123!' });

    expect(res.status).toBe(409);
  });

  it('validates the payload', async () => {
    const res = await request(app).post('/api/auth/register').send({ email: 'not-an-email', password: '123' });

    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual(['email', 'password']);
  });

  it('rejects malformed JSON with 400', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"email":');

    expect(res.status).toBe(400);
  });
});

describe('POST /api/auth/login', () => {
  it('returns a token for valid credentials', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'new.user@example.com', password: 'Secret123!' });

    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
  });

  it('returns 401 for a wrong password or unknown email', async () => {
    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: 'new.user@example.com', password: 'wrong-password' });
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'Secret123!' });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.error.message).toBe(unknownEmail.body.error.message);
  });
});

describe('GET /api/auth/me', () => {
  it('returns the current user for a valid token', async () => {
    const token = await loginAdmin(app);
    const res = await request(app).get('/api/auth/me').set(bearer(token));

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'admin@buildmart.local', role: 'admin' });
  });

  it('requires a bearer token', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Authorization', 'Basic abc')).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set(bearer('garbage'))).status).toBe(401);
  });

  it('rejects tokens signed with another secret or algorithm', async () => {
    const admin = await AppDataSource.getRepository(User).findOneByOrFail({ email: 'admin@buildmart.local' });
    const forged = jwt.sign({ role: 'admin' }, 'another-secret-entirely', { subject: admin.id });
    const unsigned = jwt.sign({ role: 'admin' }, '', { subject: admin.id, algorithm: 'none' });

    expect((await request(app).get('/api/auth/me').set(bearer(forged))).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set(bearer(unsigned))).status).toBe(401);
  });
});
