import dns from 'node:dns';
import path from 'node:path';

if (typeof dns.setDefaultResultOrder === 'function') {
  dns.setDefaultResultOrder('ipv4first');
}

const placeholderPattern = /placeholder|your[-_\s]|example|dummy|substitute|YOUR_POSTGRES_PASSWORD|UseAStrongPasswordHere/i;

export type DatabaseMode = 'local' | 'supabase';

export function hasRealValue(value: string) {
  return Boolean(value) && !placeholderPattern.test(value);
}

export function getLocalDatabaseUrl() {
  let raw = process.env.LOCAL_DATABASE_URL || process.env.DATABASE_URL || '';
  if (raw.startsWith('LOCAL_DATABASE_URL=')) {
    raw = raw.replace(/^LOCAL_DATABASE_URL=/, '');
  }
  return raw.trim();
}

export function isLocalDatabaseConfigured() {
  const url = getLocalDatabaseUrl();
  return Boolean(url) && hasRealValue(url);
}

export function getDatabaseMode(): DatabaseMode {
  const explicit = (process.env.DATABASE_MODE || '').trim().toLowerCase();
  if (explicit === 'local') return 'local';
  if (explicit === 'supabase') return 'supabase';

  if (isLocalDatabaseConfigured() && process.env.NODE_ENV !== 'production') {
    return 'local';
  }
  return 'supabase';
}

export function isLocalDatabaseMode() {
  return getDatabaseMode() === 'local';
}

export function getLocalAuthSecret() {
  return (
    process.env.LOCAL_AUTH_SECRET?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    'campuscoder-local-dev-jwt-secret'
  );
}

export function getLocalStorageDir() {
  const custom = process.env.LOCAL_STORAGE_DIR?.trim();
  if (custom) {
    return path.resolve(custom);
  }
  return path.resolve(__dirname, '../../../.local-storage');
}

export function getPublicStorageBaseUrl() {
  const base =
    process.env.LOCAL_STORAGE_PUBLIC_BASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.FRONTEND_URL?.trim() ||
    'http://localhost:3000';
  return base.replace(/\/+$/, '');
}

export function getSupabaseUrl() {
  return process.env.SUPABASE_URL || '';
}

export function getSupabasePublicKey() {
  return (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  );
}

export function getSupabaseSecretKey() {
  return (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  );
}

export function isSupabaseConfigured() {
  const url = getSupabaseUrl();
  const publicKey = getSupabasePublicKey();
  const hasSupportedPublicKey =
    publicKey.startsWith('sb_publishable_') || publicKey.length > 40;

  return (
    url.startsWith('https://') &&
    url.includes('.supabase.co') &&
    hasRealValue(url) &&
    hasSupportedPublicKey &&
    hasRealValue(publicKey)
  );
}
