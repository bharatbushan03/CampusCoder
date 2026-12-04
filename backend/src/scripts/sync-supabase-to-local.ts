import path from 'node:path';
import dotenv from 'dotenv';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import { hashLocalPassword } from '../lib/localAuth';
import {
  closeLocalPgPool,
  getLocalPgPool,
  getTableColumnTypes,
  serializeColumnValue,
} from '../lib/localPg';
import { runLocalMigrations } from '../lib/localSchema';
import { createLocalStorageApi, encodePublicStorageUrl } from '../lib/localStorage';
import {
  getSupabaseSecretKey,
  getSupabaseUrl,
  isSupabaseConfigured,
} from '../utils/supabase/config';
import { quoteIdent } from '../utils/supabase/localClient';
import { fetchWithTimeout } from '../utils/supabase/fetch';

interface TableSyncConfig {
  table: string;
  conflictColumn: string;
}

const TABLES_IN_ORDER: TableSyncConfig[] = [
  { table: 'colleges', conflictColumn: 'name' },
  { table: 'clubs', conflictColumn: 'id' },
  { table: 'profiles', conflictColumn: 'id' },
  { table: 'events', conflictColumn: 'id' },
  { table: 'event_owners', conflictColumn: 'id' },
  { table: 'registrations', conflictColumn: 'id' },
  { table: 'community_links', conflictColumn: 'id' },
  { table: 'announcements', conflictColumn: 'id' },
  { table: 'resources', conflictColumn: 'id' },
  { table: 'rate_limits', conflictColumn: 'key' },
  { table: 'showcase_projects', conflictColumn: 'id' },
  { table: 'email_otps', conflictColumn: 'id' },
  { table: 'competitions', conflictColumn: 'id' },
  { table: 'note_folders', conflictColumn: 'id' },
  { table: 'notes', conflictColumn: 'id' },
  { table: 'role_audit_logs', conflictColumn: 'id' },
  { table: 'hackathons', conflictColumn: 'id' },
  { table: 'hackathon_problem_statements', conflictColumn: 'id' },
  { table: 'hackathon_teams', conflictColumn: 'id' },
  { table: 'hackathon_team_members', conflictColumn: 'id' },
  { table: 'hackathon_submissions', conflictColumn: 'id' },
  { table: 'hackathon_evaluations', conflictColumn: 'id' },
  { table: 'certificate_templates', conflictColumn: 'id' },
  { table: 'participant_certificates', conflictColumn: 'id' },
];

function parseCliFlag(prefix: string): string | undefined {
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : undefined;
}

function sortFoldersTopologically(rows: Record<string, any>[]): Record<string, any>[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const visited = new Set<string>();
  const ordered: Record<string, any>[] = [];

  function visit(row: Record<string, any>) {
    if (!row?.id || visited.has(row.id)) return;
    if (row.parent_id && byId.has(row.parent_id)) {
      visit(byId.get(row.parent_id)!);
    }
    visited.add(row.id);
    ordered.push(row);
  }

  for (const row of rows) {
    visit(row);
  }
  return ordered;
}

async function fetchAllRows(supabase: SupabaseClient<any, any, any>, table: string) {
  const pageSize = 1000;
  const allRows: Record<string, any>[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .range(from, from + pageSize - 1);

    if (error) {
      if (error.code === 'PGRST205' || error.message?.includes('Could not find the table')) {
        return null;
      }
      throw new Error(`Failed reading "${table}" from Supabase: ${error.message}`);
    }

    const batch = (data as Record<string, any>[]) || [];
    allRows.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }

  return allRows;
}

async function mirrorPublicUrlIfSupabase(
  supabase: SupabaseClient<any, any, any>,
  supabaseBaseUrl: string,
  localStorage: ReturnType<typeof createLocalStorageApi>,
  url: unknown
): Promise<string | null> {
  if (typeof url !== 'string' || !url.startsWith(supabaseBaseUrl)) {
    return null;
  }

  const prefix = `${supabaseBaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/`;
  if (!url.startsWith(prefix)) {
    return null;
  }

  const remainder = url.slice(prefix.length);
  const slashIdx = remainder.indexOf('/');
  if (slashIdx <= 0) return null;

  const bucket = decodeURIComponent(remainder.slice(0, slashIdx));
  const objectPath = decodeURIComponent(remainder.slice(slashIdx + 1).split('?')[0]);

  try {
    const { data, error } = await supabase.storage.from(bucket).download(objectPath);
    if (error || !data) return null;

    const buffer = Buffer.from(await data.arrayBuffer());
    await localStorage.from(bucket).upload(objectPath, buffer, {
      contentType: data.type || undefined,
      upsert: true,
    });
    return encodePublicStorageUrl(bucket, objectPath);
  } catch {
    return null;
  }
}

async function mirrorTableStorageUrls(
  supabase: SupabaseClient<any, any, any>,
  supabaseBaseUrl: string,
  localStorage: ReturnType<typeof createLocalStorageApi>,
  table: string,
  rows: Record<string, any>[]
): Promise<void> {
  const urlFieldsByTable: Record<string, string[]> = {
    clubs: ['logo_url', 'banner_url'],
    profiles: ['avatar_url'],
    events: ['banner_url', 'photos_zip_url'],
    notes: ['pdf_url'],
    hackathons: ['banner_url'],
    hackathon_problem_statements: ['file_url'],
    hackathon_submissions: ['document_url'],
  };

  const singleFields = urlFieldsByTable[table] || [];

  for (const row of rows) {
    for (const field of singleFields) {
      const mirrored = await mirrorPublicUrlIfSupabase(
        supabase,
        supabaseBaseUrl,
        localStorage,
        row[field]
      );
      if (mirrored) row[field] = mirrored;
    }

    if (table === 'events') {
      for (const arrField of ['photos', 'videos']) {
        if (Array.isArray(row[arrField])) {
          const nextArr: string[] = [];
          for (const item of row[arrField]) {
            const mirrored = await mirrorPublicUrlIfSupabase(
              supabase,
              supabaseBaseUrl,
              localStorage,
              item
            );
            nextArr.push(mirrored || item);
          }
          row[arrField] = nextArr;
        }
      }
    }

    if (
      (table === 'certificate_templates' || table === 'participant_certificates') &&
      typeof row.storage_path === 'string' &&
      row.storage_path
    ) {
      try {
        const { data, error } = await supabase.storage
          .from('participant-certificates')
          .download(row.storage_path);
        if (!error && data) {
          const buffer = Buffer.from(await data.arrayBuffer());
          await localStorage.from('participant-certificates').upload(row.storage_path, buffer, {
            contentType: data.type || undefined,
            upsert: true,
          });
        }
      } catch {
        // Non-fatal if certificate object missing
      }
    }
  }
}

async function main() {
  const skipStorage = process.argv.includes('--skip-storage');
  const defaultPassword =
    parseCliFlag('--default-password=') || process.env.LOCAL_SYNC_DEFAULT_PASSWORD?.trim();

  if (!isSupabaseConfigured() || !getSupabaseSecretKey()) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_SECRET_KEY are required to sync from Supabase. Uncomment them temporarily in backend/.env (or pass via env) and re-run.'
    );
  }

  console.log('1/4 Ensuring local PostgreSQL database and schema migrations...');
  const migrationRes = await runLocalMigrations();
  console.log(
    `    Ready: "${migrationRes.database}" (${migrationRes.applied.length} newly applied, ${migrationRes.skipped.length} existing)`
  );

  const pool = getLocalPgPool();
  if (!pool) {
    throw new Error('Local PostgreSQL pool unavailable.');
  }

  const supabaseUrl = getSupabaseUrl();
  const supabase = createClient(supabaseUrl, getSupabaseSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fetchWithTimeout },
  });
  const localStorage = createLocalStorageApi();

  console.log('2/4 Syncing Supabase Auth users into local auth.users...');
  const authUsers: any[] = [];
  let page = 1;
  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) {
      throw new Error(`Failed to list Supabase Auth users: ${error.message}`);
    }
    const batch = data?.users || [];
    authUsers.push(...batch);
    if (batch.length < 200) break;
    page += 1;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ role: 'service_role' }),
    ]);

    const defaultPasswordHash = defaultPassword ? hashLocalPassword(defaultPassword) : null;
    for (const user of authUsers) {
      await client.query(
        `INSERT INTO auth.users (
           id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, role, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9)
         ON CONFLICT (id) DO UPDATE SET
           email = EXCLUDED.email,
           encrypted_password = COALESCE(auth.users.encrypted_password, EXCLUDED.encrypted_password),
           email_confirmed_at = EXCLUDED.email_confirmed_at,
           raw_app_meta_data = EXCLUDED.raw_app_meta_data,
           raw_user_meta_data = EXCLUDED.raw_user_meta_data,
           updated_at = EXCLUDED.updated_at`,
        [
          user.id,
          (user.email || '').trim().toLowerCase(),
          defaultPasswordHash,
          user.email_confirmed_at || user.confirmed_at || new Date().toISOString(),
          JSON.stringify(user.app_metadata || { provider: 'email', providers: ['email'] }),
          JSON.stringify(user.user_metadata || {}),
          user.role || 'authenticated',
          user.created_at || new Date().toISOString(),
          user.updated_at || new Date().toISOString(),
        ]
      );
    }
    console.log(`    Synced ${authUsers.length} auth user(s).`);

    console.log('3/4 Syncing public tables from Supabase to desktop PostgreSQL...');
    for (const { table, conflictColumn } of TABLES_IN_ORDER) {
      let rows = await fetchAllRows(supabase, table);
      if (rows === null) {
        console.log(`    - ${table}: skipped (not present on Supabase)`);
        continue;
      }

      if (table === 'note_folders' && rows.length > 0) {
        rows = sortFoldersTopologically(rows);
      }

      if (!skipStorage && rows.length > 0) {
        await mirrorTableStorageUrls(supabase, supabaseUrl, localStorage, table, rows);
      }

      const colTypes = await getTableColumnTypes(table);
      const validCols = new Set(colTypes.keys());
      let syncedCount = 0;

      for (const row of rows) {
        const cols = Object.keys(row).filter((k) => validCols.has(k) && row[k] !== undefined);
        if (cols.length === 0) continue;

        const quotedCols = cols.map(quoteIdent).join(', ');
        const params = cols.map((col) => serializeColumnValue(colTypes.get(col), row[col]));
        const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(', ');
        const updateCols = cols.filter((c) => c !== conflictColumn && c !== 'id');
        const onConflictSql =
          updateCols.length > 0
            ? `ON CONFLICT (${quoteIdent(conflictColumn)}) DO UPDATE SET ${updateCols
                .map((c) => `${quoteIdent(c)} = EXCLUDED.${quoteIdent(c)}`)
                .join(', ')}`
            : `ON CONFLICT (${quoteIdent(conflictColumn)}) DO NOTHING`;

        await client.query(
          `INSERT INTO public.${quoteIdent(table)} (${quotedCols}) VALUES (${placeholders}) ${onConflictSql}`,
          params
        );
        syncedCount += 1;
      }

      console.log(`    + ${table}: ${syncedCount} row(s)`);
    }

    await client.query('COMMIT');
    console.log('4/4 Sync completed successfully.');
    if (!defaultPassword && authUsers.length > 0) {
      console.log(
        'ℹ️  Note: Supabase Auth API does not export password hashes. To log in locally as a synced user, set a dev password via:\n' +
          '    npm run db:set-password -- user@example.com YourDevPassword1'
      );
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

main()
  .catch((err) => {
    console.error('❌ Supabase-to-Local sync failed:', err?.message || err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeLocalPgPool();
  });
