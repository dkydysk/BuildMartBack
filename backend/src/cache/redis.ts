import { Redis } from 'ioredis';
import { env, isTest } from '../config/env';

let client: Redis | null = null;
let lastErrorLoggedAt = 0;

/**
 * Shared Redis client. The cache is an optimisation, so the client fails fast instead of
 * queueing commands while Redis is unreachable; callers fall back to the database.
 */
export function getRedis(): Redis {
  if (!client) {
    client = new Redis(env.REDIS_URL, {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 5_000,
      // A stalled (not refused) connection must not hang requests: fall back to the database.
      commandTimeout: 500,
      retryStrategy: (attempt) => Math.min(attempt * 500, 5_000),
    });
    client.on('error', (error: Error) => {
      // Avoid flooding the logs while Redis is down and ioredis keeps reconnecting.
      if (isTest || Date.now() - lastErrorLoggedAt < 30_000) return;
      lastErrorLoggedAt = Date.now();
      console.warn(`Redis unavailable, serving without cache: ${error.message}`);
    });
  }
  return client;
}

export function isRedisReady(): boolean {
  return client?.status === 'ready';
}

/** Waits until the connection is established (or the timeout elapses). Never throws. */
export async function waitForRedis(timeoutMs = 5_000): Promise<boolean> {
  const redis = getRedis();
  if (redis.status === 'ready') return true;

  return new Promise((resolve) => {
    const onReady = () => finish(true);
    const timer = setTimeout(() => finish(false), timeoutMs);
    function finish(ready: boolean) {
      clearTimeout(timer);
      redis.off('ready', onReady);
      resolve(ready);
    }
    redis.once('ready', onReady);
  });
}

export async function closeRedis(): Promise<void> {
  if (!client) return;
  const current = client;
  client = null;
  await current.quit().catch(() => current.disconnect());
}
