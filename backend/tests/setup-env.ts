// Runs before every test file, before the application modules are imported.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://buildmart:buildmart@localhost:5432/buildmart_test';
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/1';
process.env.JWT_SECRET = 'test-jwt-secret-with-enough-length';
process.env.SEED_ON_START = 'false';
process.env.CORS_ORIGINS = 'http://localhost:5500, https://storefront.example.com/';
process.env.AUTH_RATE_LIMIT_MAX = '10000';
process.env.PROMO_RATE_LIMIT_MAX = '10000';
process.env.API_RATE_LIMIT_MAX = '100000';
process.env.BCRYPT_SALT_ROUNDS = '4';
// Tests that need Cloudinary configure (and mock) it explicitly; .env files are not read in tests.
for (const key of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) delete process.env[key];
