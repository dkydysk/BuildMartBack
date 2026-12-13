import type { CorsOptions } from 'cors';
import { env } from './env';

/** Origins from CORS_ORIGINS (comma separated, `*` allows any origin). */
export function parseAllowedOrigins(value: string): '*' | Set<string> {
  const origins = value
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return origins.includes('*') ? '*' : new Set(origins);
}

const allowedOrigins = parseAllowedOrigins(env.CORS_ORIGINS);

export const corsOptions: CorsOptions = {
  origin:
    allowedOrigins === '*'
      ? '*'
      : (origin, callback) => {
          // Requests without an Origin header (curl, server-to-server) are not subject to CORS.
          callback(null, !origin || allowedOrigins.has(origin));
        },
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['X-Cache'],
  // Tokens travel in the Authorization header, cookies are not used.
  credentials: false,
  maxAge: 600,
};
