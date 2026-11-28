import { redisCircuitBreaker, getRedisClient, isRedisReady } from '../redis';

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
}

/**
 * One window counter. Memory and Redis stores both satisfy this so the
 * limiter can fall back without knowing which store answered.
 */
export interface RateLimitStore {
  consume(key: string, windowMs: number, max: number): Promise<RateLimitDecision> | RateLimitDecision;
}

interface Bucket {
  count: number;
  resetTime: number;
}

export class MemoryRateLimitStore implements RateLimitStore {
  private readonly hits = new Map<string, Bucket>();

  constructor() {
    const timer = setInterval(() => this.sweep(), 60_000);
    if (typeof timer.unref === 'function') timer.unref();
  }

  consume(key: string, windowMs: number, max: number): RateLimitDecision {
    const now = Date.now();
    let bucket = this.hits.get(key);
    if (!bucket || now > bucket.resetTime) {
      bucket = { count: 1, resetTime: now + windowMs };
      this.hits.set(key, bucket);
    } else {
      bucket.count += 1;
    }

    const resetSeconds = Math.max(1, Math.ceil((bucket.resetTime - now) / 1000));
    return {
      allowed: bucket.count <= max,
      limit: max,
      remaining: Math.max(0, max - bucket.count),
      resetSeconds,
    };
  }

  private sweep() {
    const now = Date.now();
    for (const [key, bucket] of this.hits) {
      if (now > bucket.resetTime) this.hits.delete(key);
    }
  }
}

const CONSUME_SCRIPT = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
return { current, ttl }
`;

function decisionFromCount(count: number, ttlMs: number, windowMs: number, max: number): RateLimitDecision {
  const resetSeconds = Math.max(1, Math.ceil((ttlMs > 0 ? ttlMs : windowMs) / 1000));
  return {
    allowed: count <= max,
    limit: max,
    remaining: Math.max(0, max - count),
    resetSeconds,
  };
}

/**
 * Shared counter for auth and registration. If Redis is down or the circuit
 * is open, the per-process memory store still enforces a local ceiling.
 */
export async function consumeDistributedLimit(
  memory: MemoryRateLimitStore,
  redisKey: string,
  memoryKey: string,
  windowMs: number,
  max: number,
): Promise<RateLimitDecision> {
  if (isRedisReady() && redisCircuitBreaker.allowRequest()) {
    const redis = getRedisClient();
    if (redis) {
      try {
        const raw = (await redis.eval(CONSUME_SCRIPT, 1, redisKey, String(windowMs))) as [number | string, number | string];
        redisCircuitBreaker.recordSuccess();
        return decisionFromCount(Number(raw[0]), Number(raw[1]), windowMs, max);
      } catch (err) {
        redisCircuitBreaker.recordFailure(err);
      }
    }
  }

  return memory.consume(memoryKey, windowMs, max);
}
