import type { Request, Response, NextFunction } from 'express';
import { getRedisClient, isRedisReady, redisCircuitBreaker } from './redis';
import { REFRESH_COOKIE, SESSION_COOKIE } from './session';

interface MemoryCacheEntry<T> {
  value: T;
  expiresAt: number;
  tags: string[];
}

export interface CacheStats {
  hits: number;
  misses: number;
  l1MemoryKeys: number;
  redisConnected: boolean;
  circuitState: string;
  invalidations: number;
}

class DualTierCache {
  private memoryStore = new Map<string, MemoryCacheEntry<any>>();
  private stats = {
    l1Hits: 0,
    l2Hits: 0,
    misses: 0,
    invalidations: 0,
  };
  private sweepInterval: NodeJS.Timeout | null = null;
  private keyPrefix = 'cc:cache:';
  private tagPrefix = 'cc:tag:';

  constructor() {
    // Garbage collection sweep on local memory every 60 seconds
    this.sweepInterval = setInterval(() => this.sweepMemory(), 60_000);
    if (this.sweepInterval.unref) {
      this.sweepInterval.unref();
    }
  }

  /**
   * Fast synchronous lookup in L1 local memory only (0ms)
   */
  public getSync<T>(key: string): T | null {
    const entry = this.memoryStore.get(key);
    if (!entry) return null;

    if (Date.now() > entry.expiresAt) {
      this.memoryStore.delete(key);
      return null;
    }
    return entry.value as T;
  }

  /**
   * Dual-layer read: L1 Memory (0ms) -> L2 Redis (strict 50ms deadline)
   */
  public async get<T>(key: string): Promise<T | null> {
    // 1. Check L1 Memory (0ms instantaneous lookup)
    const memEntry = this.memoryStore.get(key);
    if (memEntry) {
      if (Date.now() <= memEntry.expiresAt) {
        this.stats.l1Hits++;
        return memEntry.value as T;
      }
      this.memoryStore.delete(key);
    }

    // 2. Fast check: Only query Redis if ready and circuit is CLOSED/HALF_OPEN
    if (!isRedisReady()) {
      this.stats.misses++;
      return null;
    }

    const redis = getRedisClient();
    if (redis) {
      try {
        const fetchPromise = redis.get(this.keyPrefix + key);
        const timeoutPromise = new Promise<null>((_, reject) =>
          setTimeout(() => reject(new Error('L2 cache deadline exceeded (50ms)')), 50)
        );

        const raw = await Promise.race([fetchPromise, timeoutPromise]);
        if (raw) {
          this.stats.l2Hits++;
          redisCircuitBreaker.recordSuccess();
          const parsed = JSON.parse(raw);
          const isEnvelope =
            parsed &&
            typeof parsed === 'object' &&
            '__v' in parsed &&
            parsed.__v === 2 &&
            'value' in parsed;
          const value = isEnvelope ? parsed.value : parsed;
          const tags = isEnvelope && Array.isArray(parsed.tags) ? parsed.tags : [];

          // Warm L1 memory cache with 60s TTL while preserving invalidation tags
          this.memoryStore.set(key, {
            value,
            expiresAt: Date.now() + 60_000,
            tags,
          });

          return value as T;
        }
      } catch (err: any) {
        redisCircuitBreaker.recordFailure(err);
      }
    }

    this.stats.misses++;
    return null;
  }

  /**
   * Dual-layer write: L1 Memory (immediate) + L2 Redis (asynchronous Write-Behind)
   */
  public async set<T>(key: string, value: T, ttlSeconds: number, tags: string[] = []): Promise<void> {
    // 1. Set L1 Memory immediately (0ms, guaranteed availability)
    this.memoryStore.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
      tags,
    });

    // 2. Set L2 Redis asynchronously in background (Write-Behind, never blocks HTTP thread)
    if (isRedisReady()) {
      const redis = getRedisClient();
      if (redis) {
        queueMicrotask(() => {
          (async () => {
            try {
              const payloadStr = JSON.stringify({ __v: 2, value, tags });
              const pipeline = redis.pipeline();

              // Store value with TTL
              pipeline.set(this.keyPrefix + key, payloadStr, 'EX', ttlSeconds);

              // Add to tag sets for group invalidation
              for (const tag of tags) {
                const tagKey = this.tagPrefix + tag;
                pipeline.sadd(tagKey, key);
                pipeline.expire(tagKey, Math.max(ttlSeconds * 2, 86400));
              }

              await pipeline.exec();
              redisCircuitBreaker.recordSuccess();
            } catch (err: any) {
              redisCircuitBreaker.recordFailure(err);
            }
          })().catch(() => {});
        });
      }
    }
  }

  /**
   * Delete a key from L1 Memory and L2 Redis
   */
  public async delete(key: string): Promise<boolean> {
    const memoryDeleted = this.memoryStore.delete(key);

    if (isRedisReady()) {
      const redis = getRedisClient();
      if (redis) {
        redis.del(this.keyPrefix + key).catch(() => {});
      }
    }

    return memoryDeleted;
  }

  /**
   * Invalidate all cached entries tagged with any of the provided tags
   */
  public async invalidateTags(tags: string[]): Promise<number> {
    if (!tags || tags.length === 0) return 0;

    const tagSet = new Set(tags);
    let count = 0;

    // 1. Invalidate in L1 Memory synchronously
    for (const [key, entry] of this.memoryStore.entries()) {
      const hasMatch = entry.tags.some((t) => tagSet.has(t));
      if (hasMatch) {
        this.memoryStore.delete(key);
        count++;
      }
    }

    // 2. Invalidate in L2 Redis via Tag Sets (bounded wait so mutations stay fast and consistent)
    if (isRedisReady()) {
      const redis = getRedisClient();
      if (redis) {
        const l2Invalidation = (async () => {
          try {
            for (const tag of tags) {
              const tagKey = this.tagPrefix + tag;
              const members = await redis.smembers(tagKey);

              if (members && members.length > 0) {
                const pipeline = redis.pipeline();
                for (const memberKey of members) {
                  pipeline.del(this.keyPrefix + memberKey);
                }
                pipeline.del(tagKey);
                await pipeline.exec();
              } else {
                await redis.del(tagKey);
              }
            }
            redisCircuitBreaker.recordSuccess();
          } catch (err: any) {
            redisCircuitBreaker.recordFailure(err);
          }
        })();

        await Promise.race([
          l2Invalidation,
          new Promise<void>((resolve) => setTimeout(resolve, 150)),
        ]);
      }
    }

    this.stats.invalidations += count;
    return count;
  }

  /**
   * Clear all L1 memory entries
   */
  public clear(): void {
    this.memoryStore.clear();
  }

  /**
   * Telemetry statistics
   */
  public getStats() {
    const totalHits = this.stats.l1Hits + this.stats.l2Hits;
    const totalRequests = totalHits + this.stats.misses;
    const hitRatio = totalRequests > 0 ? `${((totalHits / totalRequests) * 100).toFixed(1)}%` : '0.0%';

    return {
      l1MemoryHits: this.stats.l1Hits,
      l2RedisHits: this.stats.l2Hits,
      totalHits,
      misses: this.stats.misses,
      hitRatio,
      l1MemoryKeys: this.memoryStore.size,
      redisConnected: isRedisReady(),
      circuitState: redisCircuitBreaker.getState(),
      invalidations: this.stats.invalidations,
      mode: isRedisReady() ? 'Dual-Tier (Memory L1 + Redis L2)' : 'In-Memory Fallback',
    };
  }

  private sweepMemory(): void {
    const now = Date.now();
    for (const [key, entry] of this.memoryStore.entries()) {
      if (now > entry.expiresAt) {
        this.memoryStore.delete(key);
      }
    }
  }
}

export const appCache = new DualTierCache();

/**
 * Express middleware for caching JSON responses with HTTP Cache-Control & Redis support
 * @param ttlSeconds TTL in seconds
 * @param tags Array of tags for grouped invalidation
 * @param httpMaxAge Client/CDN Cache-Control max-age in seconds (optional)
 */
export function cacheRoute(ttlSeconds: number, tags: string[] = [], httpMaxAge: number = 30) {
  return async (req: Request, res: Response, next: NextFunction) => {
    // Only cache safe GET / HEAD requests
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return next();
    }

    const url = req.originalUrl || req.url;
    const accessToken = req.cookies?.[SESSION_COOKIE] as string | undefined;
    const refreshToken = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    const hasAuth = Boolean(accessToken || refreshToken || req.headers.authorization);

    res.setHeader('Vary', 'Cookie, Authorization');

    let cacheKey = `http:anon:${url}`;
    if (hasAuth) {
      // Authenticated responses may vary by user, role, or campus — never allow public/CDN caching
      res.setHeader('Cache-Control', 'private, no-store');

      const cachedSession = accessToken
        ? await appCache.get<{ user?: { id?: string }; profile?: { role?: string; college?: string } }>(`auth_session:${accessToken}`)
        : null;

      if (!cachedSession?.user?.id) {
        res.setHeader('X-Cache', 'BYPASS');
        return next();
      }

      const role = cachedSession.profile?.role || 'student';
      const collegeScope = (cachedSession.profile?.college || 'MIET').trim().toUpperCase();
      cacheKey = `http:u:${cachedSession.user.id}:${role}:${collegeScope}:${url}`;
    } else {
      // Set standard HTTP caching headers for CDN / Browser (anonymous catalog views only)
      res.setHeader('Cache-Control', `public, max-age=${httpMaxAge}, s-maxage=${ttlSeconds}, stale-while-revalidate=${ttlSeconds * 2}`);
    }

    try {
      const cached = await appCache.get<any>(cacheKey);

      if (cached !== null) {
        res.setHeader('X-Cache', 'HIT');
        return res.json(cached);
      }
    } catch (err) {
      console.warn('[Cache Middleware] Read error (continuing without cache):', err);
    }

    res.setHeader('X-Cache', 'MISS');

    // Intercept res.json to cache response payload
    const originalJson = res.json.bind(res);
    res.json = (body: any) => {
      // Only cache successful 200 responses
      if (res.statusCode >= 200 && res.statusCode < 300 && body?.ok !== false) {
        appCache.set(cacheKey, body, ttlSeconds, tags).catch((err) => {
          console.warn('[Cache Middleware] Background set error:', err);
        });
      }
      return originalJson(body);
    };

    next();
  };
}
