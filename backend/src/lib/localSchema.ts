import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';
import { createPoolConfig, getLocalPgPool } from './localPg';
import { getLocalDatabaseUrl, isLocalDatabaseConfigured } from '../utils/supabase/config';

const SUPABASE_COMPAT_BOOTSTRAP_SQL = `
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  NULL;
END
$$;

CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS storage;

CREATE TABLE IF NOT EXISTS auth.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE,
  encrypted_password text,
  email_confirmed_at timestamptz DEFAULT timezone('utc'::text, now()),
  raw_app_meta_data jsonb DEFAULT '{"provider":"email","providers":["email"]}'::jsonb,
  raw_user_meta_data jsonb DEFAULT '{}'::jsonb,
  role text DEFAULT 'authenticated',
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_auth_users_lower_email ON auth.users (lower(email));

CREATE TABLE IF NOT EXISTS auth.refresh_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  revoked boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_auth_refresh_tokens_token ON auth.refresh_tokens (token);
CREATE INDEX IF NOT EXISTS idx_auth_refresh_tokens_user_id ON auth.refresh_tokens (user_id);

CREATE OR REPLACE FUNCTION auth.jwt()
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
$$;

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(auth.jwt()->>'sub', '')::uuid;
$$;

CREATE OR REPLACE FUNCTION auth.role()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(NULLIF(auth.jwt()->>'role', ''), 'anon');
$$;

CREATE TABLE IF NOT EXISTS storage.buckets (
  id text PRIMARY KEY,
  name text NOT NULL,
  public boolean DEFAULT false,
  file_size_limit bigint,
  allowed_mime_types text[],
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS storage.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id text REFERENCES storage.buckets(id) ON DELETE CASCADE,
  name text NOT NULL,
  owner uuid,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.local_schema_migrations (
  filename text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);
`;

function resolveMigrationsDir(): string {
  const candidates = [
    path.resolve(__dirname, '../../supabase/migrations'),
    path.resolve(process.cwd(), 'supabase/migrations'),
    path.resolve(process.cwd(), 'backend/supabase/migrations'),
  ];
  for (const dir of candidates) {
    if (existsSync(dir)) return dir;
  }
  return candidates[0];
}

function sanitizeMigrationSql(filename: string, rawSql: string): string {
  let sql = rawSql.replace(/^\uFEFF/, '');

  // Fix typo in legacy cleanup migration so it executes cleanly on PostgreSQL
  if (filename === '20260716203735_remove_dsa_challenge_registrations.sql') {
    sql = sql.replace(/\br\.events_id\b/g, 'r.event_id');
  }

  // Strip standalone transaction boundaries since runner wraps each migration atomically
  sql = sql.replace(/^\s*(BEGIN|COMMIT)\s*;\s*$/gim, '');
  return sql.trim();
}

export async function ensureLocalDatabaseExists(connectionString = getLocalDatabaseUrl()): Promise<{
  created: boolean;
  database: string;
}> {
  const parsed = new URL(connectionString);
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, '')) || 'postgres';

  const testClient = new Client(createPoolConfig(connectionString));
  try {
    await testClient.connect();
    await testClient.query('SELECT 1');
    await testClient.end();
    return { created: false, database: dbName };
  } catch (err: any) {
    await testClient.end().catch(() => {});
    if (err?.code !== '3D000') {
      throw err;
    }
  }

  // Target database does not exist yet — connect to maintenance 'postgres' DB and create it
  if (!/^[a-zA-Z0-9_-]+$/.test(dbName)) {
    throw new Error(`Unsafe database name in LOCAL_DATABASE_URL: ${dbName}`);
  }

  const adminUrl = new URL(connectionString);
  adminUrl.pathname = '/postgres';
  const adminClient = new Client(createPoolConfig(adminUrl.toString()));
  await adminClient.connect();
  try {
    const existsRes = await adminClient.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (existsRes.rowCount === 0) {
      await adminClient.query(`CREATE DATABASE "${dbName}"`);
      return { created: true, database: dbName };
    }
    return { created: false, database: dbName };
  } finally {
    await adminClient.end();
  }
}

export async function runLocalMigrations(): Promise<{
  database: string;
  createdDatabase: boolean;
  applied: string[];
  skipped: string[];
}> {
  if (!isLocalDatabaseConfigured()) {
    throw new Error(
      'LOCAL_DATABASE_URL is not configured or still contains a placeholder password. Update backend/.env first.'
    );
  }

  const connectionString = getLocalDatabaseUrl();
  const dbStatus = await ensureLocalDatabaseExists(connectionString);

  const pool = getLocalPgPool();
  if (!pool) {
    throw new Error('Could not initialize local PostgreSQL pool');
  }

  const client = await pool.connect();
  const applied: string[] = [];
  const skipped: string[] = [];

  try {
    await client.query(SUPABASE_COMPAT_BOOTSTRAP_SQL);

    const existingRes = await client.query<{ filename: string }>(
      'SELECT filename FROM public.local_schema_migrations'
    );
    const alreadyApplied = new Set(existingRes.rows.map((r) => r.filename));

    const migrationsDir = resolveMigrationsDir();
    const entries = await fs.readdir(migrationsDir);
    const sqlFiles = entries.filter((name) => name.endsWith('.sql')).sort();

    for (const filename of sqlFiles) {
      if (alreadyApplied.has(filename)) {
        skipped.push(filename);
        continue;
      }

      const fullPath = path.join(migrationsDir, filename);
      const rawSql = await fs.readFile(fullPath, 'utf8');
      const sql = sanitizeMigrationSql(filename, rawSql);

      await client.query('BEGIN');
      try {
        if (sql.length > 0) {
          await client.query(sql);
        }
        await client.query(
          'INSERT INTO public.local_schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING',
          [filename]
        );
        await client.query('COMMIT');
        applied.push(filename);
      } catch (err: any) {
        await client.query('ROLLBACK').catch(() => {});
        throw new Error(`Migration "${filename}" failed: ${err?.message || err}`);
      }
    }

    return {
      database: dbStatus.database,
      createdDatabase: dbStatus.created,
      applied,
      skipped,
    };
  } finally {
    client.release();
  }
}
