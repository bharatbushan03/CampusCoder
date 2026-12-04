import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../types/database.types';
import { getSupabaseSecretKey, getSupabaseUrl, isLocalDatabaseMode } from './config';
import { fetchWithTimeout } from './fetch';
import { createLocalSupabaseClient } from './localClient';

let adminClientInstance: ReturnType<typeof createClient<Database>> | null = null;
let localAdminClientInstance: ReturnType<typeof createClient<Database>> | null = null;

export function createAdminClient() {
  if (isLocalDatabaseMode()) {
    if (!localAdminClientInstance) {
      localAdminClientInstance = createLocalSupabaseClient('admin') as unknown as ReturnType<
        typeof createClient<Database>
      >;
    }
    return localAdminClientInstance;
  }

  if (adminClientInstance) {
    return adminClientInstance;
  }

  const supabaseUrl = getSupabaseUrl();
  const serviceRoleKey = getSupabaseSecretKey();

  if (!serviceRoleKey) {
    console.warn('Warning: SUPABASE_SECRET_KEY is missing. Admin queries requiring bypass will fail.');
  }

  adminClientInstance = createClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: { fetch: fetchWithTimeout },
  });

  return adminClientInstance;
}
