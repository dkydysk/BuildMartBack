import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

// Local runs read backend/.env or the repository-level .env (shared with docker compose).
// In containers and on Render the variables come from the environment itself.
loadDotenv({ path: ['.env', '../.env'], quiet: true });

const DEV_JWT_SECRET = 'dev-only-insecure-jwt-secret-change-me';
const DEV_ADMIN_PASSWORD = 'Admin12345!';

const envSchema = z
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
      .regex(/^\d+(ms|s|m|h|d|w|y)?$/, 'Use a number of seconds or a value like 15m, 12h, 7d')
      .default('1d'),
    BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(15).default(10),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(20),

    CORS_ORIGINS: z.string().default('http://localhost:5500,http://127.0.0.1:5500'),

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
    if (value.ADMIN_PASSWORD === DEV_ADMIN_PASSWORD) {
      ctx.addIssue({
        code: 'custom',
        path: ['ADMIN_PASSWORD'],
        message: 'Change the default ADMIN_PASSWORD in production',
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
