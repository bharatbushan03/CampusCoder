import crypto from 'node:crypto';
import type { Request } from 'express';
import { getRedisClient, isRedisReady, redisCircuitBreaker } from '../redis';
import { maskClientIp, summarizeUserAgent } from './clientHint';

export type SecurityAction =
  | 'login_success'
  | 'login_failure'
  | 'logout'
  | 'profile_update'
  | 'password_reset'
  | 'password_reset_requested'
  | 'avatar_update'
  | 'session_revoked';

export interface SecurityEvent {
  id: string;
  userId: string;
  action: SecurityAction;
  at: string;
  ipHint: string;
  clientHint: string;
}

const MAX_PER_USER = 40;
const MAX_USERS = 2000;
const REDIS_TTL_SECONDS = 60 * 60 * 24 * 30;

export interface SecurityAuditStore {
  record(input: Omit<SecurityEvent, 'id' | 'at'>): Promise<SecurityEvent>;
  list(userId: string, limit: number): Promise<SecurityEvent[]>;
}

/**
 * Append-only account history. Each user can read only their own events.
 * Memory is always written so a single server stays correct. Redis, when
 * configured, shares the same history across servers for 30 days.
 */
export class SecurityAuditLog implements SecurityAuditStore {
  private readonly byUser = new Map<string, SecurityEvent[]>();

  async record(input: Omit<SecurityEvent, 'id' | 'at'>): Promise<SecurityEvent> {
    const event: SecurityEvent = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      userId: input.userId,
      action: input.action,
      ipHint: input.ipHint,
      clientHint: input.clientHint,
    };

    const next = [event, ...(this.byUser.get(input.userId) ?? [])].slice(0, MAX_PER_USER);
    if (this.byUser.has(input.userId)) this.byUser.delete(input.userId);
    this.byUser.set(input.userId, next);
    while (this.byUser.size > MAX_USERS) {
      const oldest = this.byUser.keys().next().value;
      if (!oldest) break;
      this.byUser.delete(oldest);
    }

    await this.mirror(event);
    return event;
  }

  async list(userId: string, limit: number): Promise<SecurityEvent[]> {
    const local = (this.byUser.get(userId) ?? []).slice(0, limit);
    const remote = await this.readRedis(userId, limit);
    if (remote.length === 0) return local;

    const merged = new Map<string, SecurityEvent>();
    for (const event of [...remote, ...local]) {
      if (event.userId === userId) merged.set(event.id, event);
    }
    return [...merged.values()].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, limit);
  }

  private async mirror(event: SecurityEvent) {
    if (!isRedisReady()) return;
    const redis = getRedisClient();
    if (!redis) return;
    try {
      const key = `cc:security:${event.userId}`;
      const pipeline = redis.pipeline();
      pipeline.lpush(key, JSON.stringify(event));
      pipeline.ltrim(key, 0, MAX_PER_USER - 1);
      pipeline.expire(key, REDIS_TTL_SECONDS);
      await pipeline.exec();
    } catch (err) {
      redisCircuitBreaker.recordFailure(err);
    }
  }

  private async readRedis(userId: string, limit: number): Promise<SecurityEvent[]> {
    if (!isRedisReady()) return [];
    const redis = getRedisClient();
    if (!redis) return [];
    try {
      const raw = await redis.lrange(`cc:security:${userId}`, 0, Math.max(0, limit - 1));
      redisCircuitBreaker.recordSuccess();
      return raw.flatMap((entry) => {
        try {
          const parsed = JSON.parse(entry) as SecurityEvent;
          if (!parsed || parsed.userId !== userId || typeof parsed.action !== 'string') return [];
          return [parsed];
        } catch {
          return [];
        }
      });
    } catch (err) {
      redisCircuitBreaker.recordFailure(err);
      return [];
    }
  }
}

export const securityAudit: SecurityAuditStore = new SecurityAuditLog();

export async function recordSecurityEvent(req: Request, userId: string, action: SecurityAction) {
  if (!userId) return;
  try {
    await securityAudit.record({
      userId,
      action,
      ipHint: maskClientIp(req.ip || req.socket.remoteAddress),
      clientHint: summarizeUserAgent(req.get('user-agent')),
    });
  } catch (err) {
    console.warn('[SecurityAudit] Could not record event:', err);
  }
}
