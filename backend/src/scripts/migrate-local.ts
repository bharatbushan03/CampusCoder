import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import { closeLocalPgPool } from '../lib/localPg';
import { runLocalMigrations } from '../lib/localSchema';

async function main() {
  console.log('🚀 CampusCoder Local PostgreSQL Migration Runner');
  const result = await runLocalMigrations();

  if (result.createdDatabase) {
    console.log(`✅ Created database "${result.database}" on local PostgreSQL server.`);
  } else {
    console.log(`✅ Connected to database "${result.database}".`);
  }

  console.log(`📦 Applied migrations: ${result.applied.length}`);
  for (const file of result.applied) {
    console.log(`   + ${file}`);
  }
  console.log(`⏭️  Already applied (skipped): ${result.skipped.length}`);
  console.log('🎉 Local PostgreSQL schema is ready.');
}

main()
  .catch((err) => {
    console.error('❌ Local migration failed:', err?.message || err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeLocalPgPool();
  });
