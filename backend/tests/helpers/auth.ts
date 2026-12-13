import type { Express } from 'express';
import request from 'supertest';

let counter = 0;

export async function registerCustomer(app: Express): Promise<{ token: string; email: string }> {
  counter += 1;
  const email = `customer${Date.now()}_${counter}@example.com`;
  const res = await request(app).post('/api/auth/register').send({ email, password: 'Customer123!' });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { token: res.body.token, email };
}

export async function loginAdmin(app: Express): Promise<string> {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@buildmart.local', password: 'Admin12345!' });
  if (res.status !== 200) throw new Error(`admin login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.token;
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
