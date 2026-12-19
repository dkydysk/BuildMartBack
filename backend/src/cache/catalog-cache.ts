import { env, isTest } from '../config/env';
import { getRedis, isRedisReady } from './redis';

const PAGES_PREFIX = 'catalog:pages';
const VERSION_KEY = 'catalog:meta:version';

export type CacheStatus = 'HIT' | 'MISS';

export interface CachedResult<T> {
  value: T;
  cache: CacheStatus;
}

/**
 * Builds a canonical query string: keys sorted, undefined values dropped, defaults applied
 * by validation beforehand. `?limit=12&page=1` and `?page=1&limit=12` share one cache entry.
 */
export function canonicalQueryString(query: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const key of Object.keys(query).sort()) {
    const value = query[key];
    if (value !== undefined && value !== null) params.append(key, String(value));
  }
  return params.toString();
}

async function currentVersion(): Promise<string> {
  return (await getRedis().get(VERSION_KEY)) ?? '0';
}

/**
 * Read-through cache for catalog reads.
 *
 * Keys look like `catalog:pages:v3:products?limit=12&order=asc&page=1&sort_by=price`. The version
 * is bumped on every catalog change, so a slow request that read the database before the
 * change can never repopulate the new generation with stale data.
 */
export async function cached<T>(resource: string, loader: () => Promise<T>): Promise<CachedResult<T>> {
  if (!isRedisReady()) return { value: await loader(), cache: 'MISS' };

  let key: string | null = null;
  try {
    key = `${PAGES_PREFIX}:v${await currentVersion()}:${resource}`;
    const hit = await getRedis().get(key);
    if (hit !== null) return { value: JSON.parse(hit) as T, cache: 'HIT' };
  } catch (error) {
    console.warn('Catalog cache read failed:', (error as Error).message);
  }

  const value = await loader();
  if (key) {
    await getRedis()
      .set(key, JSON.stringify(value), 'EX', env.CACHE_TTL_SECONDS)
      .catch((error: Error) => console.warn('Catalog cache write failed:', error.message));
  }
  return { value, cache: 'MISS' };
}

let invalidationPending = false;

/** Redis is (re)connecting: drop the cache as soon as it is reachable again. */
function invalidateOnReconnect(): void {
  if (invalidationPending) return;
  invalidationPending = true;
  console.warn('Redis is unavailable: the catalog cache will be invalidated once it reconnects');
  getRedis().once('ready', () => {
    invalidationPending = false;
    void invalidateCatalogCache();
  });
}

/**
 * Drops every cached catalog page. Called after any product create / update / delete (and
 * after seeding the catalog) so clients immediately see fresh data.
 */
export async function invalidateCatalogCache(): Promise<void> {
  if (!isRedisReady()) {
    invalidateOnReconnect();
    return;
  }
  try {
    const redis = getRedis();
    const version = await redis.incr(VERSION_KEY);

    let removed = 0;
    let cursor = '0';
    do {
      const [next, keys] = await redis.scan(cursor, 'MATCH', `${PAGES_PREFIX}:*`, 'COUNT', 200);
      cursor = next;
      if (keys.length > 0) removed += await redis.unlink(...keys);
    } while (cursor !== '0');

    if (!isTest) console.log(`Catalog cache invalidated: ${removed} cached responses removed, generation v${version}`);
  } catch (error) {
    console.warn('Catalog cache invalidation failed:', (error as Error).message);
    if (!isRedisReady()) invalidateOnReconnect();
  }
}
