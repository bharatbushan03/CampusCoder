import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import { hashLocalPassword } from '../lib/localAuth';
import { closeLocalPgPool, queryLocalPg } from '../lib/localPg';
import { isLocalDatabaseConfigured } from '../utils/supabase/config';

async function main() {
  if (!isLocalDatabaseConfigured()) {
    throw new Error('LOCAL_DATABASE_URL is not configured in backend/.env.');
  }

  const args = process.argv.slice(2);
  const mode = args[0];
  const email = (args[1] || '').trim().toLowerCase();
  const value = args[2];

  if (!email || !['set-password', 'set-role'].includes(mode || '')) {
    console.error('Usage:');
    console.error('  npm run db:set-password -- <email> <new-password>');
    console.error('  npm run db:promote-admin -- <email>');
    process.exitCode = 1;
    return;
  }

  const userRes = await queryLocalPg<{ id: string; email: string }>(
    'SELECT id, email FROM auth.users WHERE lower(email) = lower($1) LIMIT 1',
    [email]
  );
  const user = userRes.rows[0];
  if (!user) {
    throw new Error(`No local auth user found for "${email}". Sign up or run db:sync:local first.`);
  }

  if (mode === 'set-password') {
    if (!value || value.length < 8) {
      throw new Error('Password must be at least 8 characters.');
    }
    const hash = hashLocalPassword(value);
    await queryLocalPg(
      `UPDATE auth.users SET encrypted_password = $1, updated_at = timezone('utc'::text, now()) WHERE id = $2`,
      [hash, user.id],
      { role: 'service_role' }
    );
    console.log(`✅ Updated local password for ${user.email}`);
  } else if (mode === 'set-role') {
    const role = (value || 'admin').trim().toLowerCase();
    if (!['student', 'organizer', 'admin'].includes(role)) {
      throw new Error('Role must be student, organizer, or admin.');
    }
    await queryLocalPg(
      `UPDATE public.profiles SET role = $1, club_id = CASE WHEN $1 = 'organizer' THEN club_id ELSE NULL END WHERE id = $2`,
      [role, user.id],
      { role: 'service_role' }
    );
    await queryLocalPg(
      `UPDATE auth.users SET raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('role', $1::text) WHERE id = $2`,
      [role, user.id],
      { role: 'service_role' }
    );
    console.log(`✅ Updated role for ${user.email} -> ${role}`);
  }
}

main()
  .catch((err) => {
    console.error('❌ Local user management failed:', err?.message || err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeLocalPgPool();
  });
