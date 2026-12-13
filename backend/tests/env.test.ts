import { describe, expect, it } from 'vitest';
import { envSchema } from '../src/config/env';

const base = { DATABASE_URL: 'postgres://localhost/db' };
const production = {
  ...base,
  NODE_ENV: 'production',
  JWT_SECRET: 'a'.repeat(64),
  ADMIN_PASSWORD: 'Str0ng-Admin-Pass',
};

const failingPaths = (input: Record<string, string>) => {
  const result = envSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
};

describe('environment validation', () => {
  it('accepts a minimal development configuration with defaults', () => {
    const env = envSchema.parse(base);

    expect(env).toMatchObject({ PORT: 3000, CACHE_TTL_SECONDS: 90, TRUST_PROXY: false, DB_SSL: false });
  });

  it('accepts a strong production configuration', () => {
    expect(failingPaths(production)).toEqual([]);
  });

  it('rejects default or weak secrets in production', () => {
    expect(failingPaths({ ...production, JWT_SECRET: 'short-but-16-chars' })).toEqual(['JWT_SECRET']);
    expect(failingPaths({ ...production, ADMIN_PASSWORD: 'Admin12345!' })).toEqual(['ADMIN_PASSWORD']);
    expect(failingPaths({ ...production, ADMIN_PASSWORD: 'password1234' })).toEqual(['ADMIN_PASSWORD']);
  });

  it('treats a unit-less JWT_EXPIRES_IN as seconds', () => {
    expect(envSchema.parse({ ...base, JWT_EXPIRES_IN: '3600' }).JWT_EXPIRES_IN).toBe('3600s');
    expect(envSchema.parse({ ...base, JWT_EXPIRES_IN: '12h' }).JWT_EXPIRES_IN).toBe('12h');
  });

  it('parses TRUST_PROXY', () => {
    expect(envSchema.parse({ ...base, TRUST_PROXY: '1' }).TRUST_PROXY).toBe(1);
    expect(envSchema.parse({ ...base, TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(true);
    expect(failingPaths({ ...base, TRUST_PROXY: 'yes please' })).toEqual(['TRUST_PROXY']);
  });
});
