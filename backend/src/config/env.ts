import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

// Local runs read backend/.env or the repository-level .env (shared with docker compose).
// In containers and on Render the variables come from the environment itself. Tests never
// read .env files so a developer's local credentials (e.g. Cloudinary) cannot leak into them.
if (process.env.NODE_ENV !== 'test') {
  loadDotenv({ path: ['.env', '../.env'], quiet: true });
}

const DEV_JWT_SECRET = 'dev-only-insecure-jwt-secret-change-me';
const DEV_ADMIN_PASSWORD = 'Admin12345!';

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    // Render exposes the public URL of a web service as RENDER_EXTERNAL_URL.
    PUBLIC_URL: z.url().default(process.env.RENDER_EXTERNAL_URL ?? 'http://localhost:3000'),

    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    DB_SSL: z.stringbool().default(false),
    DB_LOGGING: z.stringbool().default(false),

    REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
    CACHE_TTL_SECONDS: z.coerce.number().int().min(1).max(86_400).default(90),

    JWT_SECRET: z.string().min(16).default(DEV_JWT_SECRET),
    JWT_EXPIRES_IN: z
      .string()
      .trim()
      .regex(/^\d+(ms|s|m|h|d|w|y)?$/, 'Use a number of seconds or a value like 15m, 12h, 7d')
      .default('1d')
      // jsonwebtoken reads unit-less strings as milliseconds; a bare number here means seconds.
      .transform((value) => (/^\d+$/.test(value) ? `${value}s` : value)),
    BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(15).default(10),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(20),
    PROMO_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
    API_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(300),
    // Number of reverse proxies in front of the API (Render: 1). Keep `false` when the API is
    // reached directly, otherwise clients could spoof X-Forwarded-For to dodge rate limits.
    TRUST_PROXY: z
      .string()
      .trim()
      .regex(/^(true|false|\d+)$/, 'Use true, false or the number of proxies')
      .default('false')
      .transform((value) => (value === 'true' ? true : value === 'false' ? false : Number(value))),

    CORS_ORIGINS: z.string().default('https://buildmart-storefront-ljyh.onrender.com,http://localhost:5173,http://localhost:8080'),

    ADMIN_EMAIL: z.email().default('admin@buildmart.local'),
    ADMIN_PASSWORD: z.string().min(8).default(DEV_ADMIN_PASSWORD),
    SEED_ON_START: z.stringbool().default(false),

    CLOUDINARY_CLOUD_NAME: z.string().optional(),
    CLOUDINARY_API_KEY: z.string().optional(),
    CLOUDINARY_API_SECRET: z.string().optional(),
    CLOUDINARY_FOLDER: z.string().default('buildmart/products'),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV !== 'production') return;
    if (value.JWT_SECRET === DEV_JWT_SECRET || value.JWT_SECRET.length < 32) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: 'Set a random JWT_SECRET of at least 32 characters in production',
      });
    }
    const password = value.ADMIN_PASSWORD;
    const characterClasses = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length;
    if (password === DEV_ADMIN_PASSWORD || password.length < 12 || characterClasses < 3) {
      ctx.addIssue({
        code: 'custom',
        path: ['ADMIN_PASSWORD'],
        message:
          'In production ADMIN_PASSWORD must be at least 12 characters long and mix 3 of: lowercase, uppercase, digits, symbols',
      });
    }
  });

// Treat empty values (e.g. `CLOUDINARY_API_KEY=` in .env) as unset.
const rawEnv = Object.fromEntries(
  Object.entries(process.env).filter(([, value]) => value !== undefined && value.trim() !== ''),
);

const parsed = envSchema.safeParse(rawEnv);

if (!parsed.success) {
  const problems = parsed.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`);
  console.error(`Invalid environment configuration:\n${problems.join('\n')}`);
  process.exit(1);
}

export const env = parsed.data;

export const isProduction = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
