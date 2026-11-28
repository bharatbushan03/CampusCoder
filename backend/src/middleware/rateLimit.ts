import type { Request, Response, NextFunction } from 'express';
import { consumeDistributedLimit, MemoryRateLimitStore } from '../lib/security/rateLimitStore';

interface RateLimitOptions {
  windowMs: number;
  max: number;
  prefix?: string;
  message?: string;
  /**
   * When true, the counter is shared through Redis (with a memory fallback
   * if Redis is unavailable). Auth and registration use this. The global
   * limiter stays in-process so ordinary page traffic does not wait on Redis.
   */
  distributed?: boolean;
  keyGenerator?: (req: Request) => string;
  skip?: (req: Request) => boolean;
}

export function createRateLimiter(options: RateLimitOptions) {
  const {
    windowMs,
    max,
    prefix = 'rl',
    message = 'Too many requests, please try again later.',
    distributed = false,
    keyGenerator = (req: Request) => {
      const authedUserId = (req as Request & { user?: { id?: string } }).user?.id;
      if (authedUserId) {
        return `usr_${authedUserId}`;
      }
      return req.ip || req.socket.remoteAddress || 'unknown';
    },
    skip = () => false,
  } = options;

  const memory = new MemoryRateLimitStore();

  return async (req: Request, res: Response, next: NextFunction) => {
    if (skip(req)) {
      return next();
    }

    const memoryKey = keyGenerator(req);
    const decision = distributed
      ? await consumeDistributedLimit(memory, `cc:ratelimit:${prefix}:${memoryKey}`, memoryKey, windowMs, max)
      : memory.consume(memoryKey, windowMs, max);

    res.setHeader('RateLimit-Limit', decision.limit);
    res.setHeader('RateLimit-Remaining', decision.remaining);
    res.setHeader('RateLimit-Reset', decision.resetSeconds);

    if (!decision.allowed) {
      res.setHeader('Retry-After', decision.resetSeconds);
      return res.status(429).json({
        ok: false,
        error: message,
        retryAfter: decision.resetSeconds,
      });
    }

    next();
  };
}

export const globalRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 300,
  prefix: 'global',
  message: 'Too many requests from this IP. Please wait a minute before making more requests.',
  skip: (req: Request) => req.path === '/health' || req.path === '/api/health' || req.path === '/',
});

export const authRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  prefix: 'auth',
  distributed: true,
  message: 'Too many authentication attempts. Please wait 60 seconds before trying again.',
});

export const registrationRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 10,
  prefix: 'rsvp',
  distributed: true,
  message: 'Too many event registration attempts. Please wait a minute.',
});

export const likeRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  prefix: 'like',
  distributed: true,
  message: 'Too many likes submitted. Please wait a moment.',
});
