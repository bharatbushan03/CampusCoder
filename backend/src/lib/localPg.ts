import { Pool, types, type CustomTypesConfig, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import { getLocalDatabaseUrl, isLocalDatabaseConfigured } from '../utils/supabase/config';

let pool: Pool | null = null;
let poolConnectionString = '';
const columnTypeCache = new Map<string, Map<string, string>>();

const localPgTypes: CustomTypesConfig = {
  getTypeParser(id: number, format?: 'text' | 'binary') {
    // DATE (1082): return YYYY-MM-DD string without local timezone conversion
    if (id === 1082) {
      return (val: string) => val;
    }
    // TIMESTAMPTZ (1184): return canonical UTC ISO-8601 string like PostgREST
    if (id === 1184) {
      return (val: string) => {
        const parsed = new Date(val);
        return Number.isNaN(parsed.getTime()) ? val : parsed.toISOString();
      };
    }
    // TIMESTAMP WITHOUT TIME ZONE (1114): normalize to ISO-like UTC string
    if (id === 1114) {
      return (val: string) => {
        const normalized = val.includes('T') ? val : `${val.replace(' ', 'T')}Z`;
        const parsed = new Date(normalized);
        return Number.isNaN(parsed.getTime()) ? val : parsed.toISOString();
      };
    }
    // INT8 / BIGINT (20) & NUMERIC (1700): parse as JS number like PostgREST
    if (id === 20 || id === 1700) {
      return (val: string) => {
        const num = Number(val);
        return Number.isNaN(num) ? val : num;
      };
    }
    return types.getTypeParser(id, format as any);
  },
};

export function createPoolConfig(connectionString: string) {
  const needsSsl = /sslmode=(require|verify-ca|verify-full)/i.test(connectionString);
  return {
    connectionString,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    max: 15,
    types: localPgTypes,
  };
}

export function getLocalPgPool(): Pool | null {
  if (!isLocalDatabaseConfigured()) {
    return null;
  }

  const connectionString = getLocalDatabaseUrl();
  if (pool && poolConnectionString === connectionString) {
    return pool;
  }

  if (pool) {
    void pool.end().catch(() => {});
    pool = null;
  }

  pool = new Pool(createPoolConfig(connectionString));
  poolConnectionString = connectionString;

  pool.on('error', (err) => {
    console.warn('[Local PG] Pool background error:', err.message);
  });

  return pool;
}

export async function closeLocalPgPool(): Promise<void> {
  if (pool) {
    const active = pool;
    pool = null;
    poolConnectionString = '';
    columnTypeCache.clear();
    await active.end().catch(() => {});
  }
}

export function clearColumnTypeCache(table?: string): void {
  if (table) {
    columnTypeCache.delete(table);
  } else {
    columnTypeCache.clear();
  }
}

export async function checkLocalPg(): Promise<{
  connected: boolean;
  latencyMs?: number;
  error?: string;
  database?: string;
}> {
  if (!isLocalDatabaseConfigured()) {
    return {
      connected: false,
      error: 'LOCAL_DATABASE_URL is not configured (or still uses a placeholder password)',
    };
  }

  const p = getLocalPgPool();
  if (!p) {
    return { connected: false, error: 'Failed to initialize PostgreSQL connection pool' };
  }

  const start = Date.now();
  try {
    const res = await p.query<{ db: string }>('SELECT current_database() AS db');
    return {
      connected: true,
      latencyMs: Math.max(1, Date.now() - start),
      database: res.rows[0]?.db,
    };
  } catch (err: any) {
    return {
      connected: false,
      error: err?.message || 'Unable to connect to local PostgreSQL server',
    };
  }
}

export async function getTableColumnTypes(
  table: string,
  schema = 'public'
): Promise<Map<string, string>> {
  const cacheKey = `${schema}.${table}`;
  const cached = columnTypeCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const p = getLocalPgPool();
  if (!p) {
    return new Map();
  }

  try {
    const res = await p.query<{ column_name: string; udt_name: string }>(
      `SELECT column_name, udt_name
       FROM information_schema.columns
       WHERE table_schema = $1 AND table_name = $2`,
      [schema, table]
    );
    const map = new Map<string, string>();
    for (const row of res.rows) {
      map.set(row.column_name, row.udt_name);
    }
    if (map.size > 0) {
      columnTypeCache.set(cacheKey, map);
    }
    return map;
  } catch {
    return new Map();
  }
}

export function serializeColumnValue(udtName: string | undefined, value: unknown): unknown {
  if (value === undefined || value === null) {
    return value;
  }
  if (udtName === 'jsonb' || udtName === 'json') {
    if (typeof value === 'string') {
      return value;
    }
    return JSON.stringify(value);
  }
  return value;
}

export async function queryLocalPg<T extends QueryResultRow = any>(
  sql: string,
  params: any[] = [],
  claims?: Record<string, any> | null
): Promise<QueryResult<T>> {
  const p = getLocalPgPool();
  if (!p) {
    throw new Error('Local PostgreSQL is not configured. Set LOCAL_DATABASE_URL in backend/.env.');
  }

  if (!claims) {
    return p.query<T>(sql, params);
  }

  const client: PoolClient = await p.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    const result = await client.query<T>(sql, params);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
