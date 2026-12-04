import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';

import { isAzureDbConfigured } from '../src/lib/azureDb';
import { isAzureStorageConfigured } from '../src/lib/azureStorage';
import { buildMimeMessage, extractEmailAddress } from '../src/lib/dockerSmtp';
import { getEmailMode, getResendClient, sendAppEmail } from '../src/lib/email';
import {
  hashLocalPassword,
  signLocalJwt,
  verifyLocalJwt,
  verifyLocalPassword,
} from '../src/lib/localAuth';
import { serializeColumnValue } from '../src/lib/localPg';
import {
  createLocalStorageApi,
  normalizeObjectPath,
  PUBLIC_STORAGE_BUCKETS,
  verifySignedStorageToken,
} from '../src/lib/localStorage';
import {
  getDatabaseMode,
  isLocalDatabaseConfigured,
} from '../src/utils/supabase/config';
import {
  compileFilters,
  compileOrExpression,
  parseSelectSpec,
  quoteIdent,
} from '../src/utils/supabase/localClient';

const originalEnv = { ...process.env };
const tempStorageDirs: string[] = [];

after(async () => {
  process.env = { ...originalEnv };
  for (const dir of tempStorageDirs) {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

describe('database mode configuration and cloud bypass', () => {
  it('switches cleanly between local and supabase modes', () => {
    process.env.DATABASE_MODE = 'local';
    process.env.LOCAL_DATABASE_URL = 'postgresql://postgres:secret@localhost:5432/campuscoder';
    process.env.AZURE_DB_CONNECTION_STRING = 'postgresql://user:pass@myserver.postgres.database.azure.com:5432/db';
    process.env.AZURE_STORAGE_CONNECTION_STRING = 'DefaultEndpointsProtocol=https;AccountName=realacct;AccountKey=abc123==;EndpointSuffix=core.windows.net';

    assert.equal(getDatabaseMode(), 'local');
    assert.equal(isLocalDatabaseConfigured(), true);
    assert.equal(isAzureDbConfigured(), false);
    assert.equal(isAzureStorageConfigured(), false);

    process.env.DATABASE_MODE = 'supabase';
    assert.equal(getDatabaseMode(), 'supabase');
    assert.equal(isAzureDbConfigured(), true);
    assert.equal(isAzureStorageConfigured(), true);
  });

  it('treats placeholder passwords in LOCAL_DATABASE_URL and AZURE_DB_CONNECTION_STRING as unconfigured', () => {
    process.env.DATABASE_MODE = 'local';
    process.env.LOCAL_DATABASE_URL = 'postgresql://postgres:YOUR_POSTGRES_PASSWORD@localhost:5432/campuscoder';
    assert.equal(isLocalDatabaseConfigured(), false);

    process.env.DATABASE_MODE = 'supabase';
    process.env.AZURE_DB_CONNECTION_STRING = 'postgresql://admin:UseAStrongPasswordHere@campuscoder-pg-12345.postgres.database.azure.com:5432/campuscoder';
    assert.equal(isAzureDbConfigured(), false);
  });
});

describe('local auth password hashing and JWT verification', () => {
  it('hashes and verifies scrypt passwords securely', () => {
    const hash = hashLocalPassword('CampusCoder2026!');
    assert.ok(hash.startsWith('scrypt$'));
    assert.equal(verifyLocalPassword('CampusCoder2026!', hash), true);
    assert.equal(verifyLocalPassword('WrongPassword!', hash), false);
    assert.equal(verifyLocalPassword('CampusCoder2026!', null), false);
    assert.equal(verifyLocalPassword('CampusCoder2026!', 'invalid-format'), false);
  });

  it('signs and verifies HS256 JWTs and rejects tampered or expired tokens', () => {
    process.env.LOCAL_AUTH_SECRET = 'test-local-auth-secret-32-chars-minimum';
    const { token } = signLocalJwt(
      {
        sub: '11111111-1111-1111-1111-111111111111',
        email: 'student@campuscoder.edu',
        role: 'authenticated',
      },
      3600
    );

    const decoded = verifyLocalJwt(token);
    assert.ok(decoded);
    assert.equal(decoded.sub, '11111111-1111-1111-1111-111111111111');
    assert.equal(decoded.email, 'student@campuscoder.edu');

    const tampered = `${token.slice(0, -4)}xxxx`;
    assert.equal(verifyLocalJwt(tampered), null);

    const expired = signLocalJwt(
      {
        sub: '11111111-1111-1111-1111-111111111111',
        email: 'student@campuscoder.edu',
        role: 'authenticated',
      },
      -10
    );
    assert.equal(verifyLocalJwt(expired.token), null);
  });
});

describe('local disk storage and signed URLs', () => {
  it('rejects directory traversal paths', () => {
    assert.throws(() => normalizeObjectPath('../secret.txt'));
    assert.throws(() => normalizeObjectPath('folder/../../etc/passwd'));
    assert.throws(() => normalizeObjectPath('bad\0path.png'));
    assert.equal(normalizeObjectPath('/banners/2026/hero.png'), 'banners/2026/hero.png');
  });

  it('uploads, downloads, signs, and removes objects safely', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cc-local-storage-'));
    tempStorageDirs.push(tempDir);
    process.env.LOCAL_STORAGE_DIR = tempDir;
    process.env.LOCAL_AUTH_SECRET = 'test-local-auth-secret-32-chars-minimum';
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';

    const storage = createLocalStorageApi();
    const certs = storage.from('participant-certificates');
    assert.equal(PUBLIC_STORAGE_BUCKETS.has('participant-certificates'), false);
    assert.equal(PUBLIC_STORAGE_BUCKETS.has('banners'), true);

    const uploadRes = await certs.upload('issued/event-1/cert.svg', Buffer.from('<svg>ok</svg>'), {
      contentType: 'image/svg+xml',
      upsert: false,
    });
    assert.equal(uploadRes.error, null);

    // Non-upsert duplicate must fail
    const dupRes = await certs.upload('issued/event-1/cert.svg', Buffer.from('<svg>dup</svg>'), {
      upsert: false,
    });
    assert.ok(dupRes.error);

    const downloadRes = await certs.download('issued/event-1/cert.svg');
    assert.equal(downloadRes.error, null);
    assert.ok(downloadRes.data);
    assert.equal(Buffer.from(await downloadRes.data.arrayBuffer()).toString('utf8'), '<svg>ok</svg>');

    const signedRes = await certs.createSignedUrl('issued/event-1/cert.svg', 300, {
      download: 'winner-cert.svg',
    });
    assert.equal(signedRes.error, null);
    assert.ok(signedRes.data?.signedUrl.startsWith('http://localhost:3000/api/storage/signed?token='));

    const tokenParam = new URL(signedRes.data!.signedUrl).searchParams.get('token');
    const claims = verifySignedStorageToken(tokenParam);
    assert.ok(claims);
    assert.equal(claims.bucket, 'participant-certificates');
    assert.equal(claims.path, 'issued/event-1/cert.svg');
    assert.equal(claims.download, 'winner-cert.svg');

    const removeRes = await certs.remove(['issued/event-1/cert.svg']);
    assert.equal(removeRes.error, null);
    const missingDownload = await certs.download('issued/event-1/cert.svg');
    assert.ok(missingDownload.error);
  });
});

describe('SQL query builder parsing and serialization helpers', () => {
  it('parses flat and nested relational select specifications', () => {
    const parsed = parseSelectSpec(
      'id, role, attendance_status, team_id, hackathon_teams(id, name, hackathons(id, title, slug))'
    );
    assert.equal(parsed.includeAll, false);
    assert.deepEqual(parsed.columns, ['id', 'role', 'attendance_status', 'team_id']);
    assert.equal(parsed.relations.length, 1);
    assert.equal(parsed.relations[0].name, 'hackathon_teams');
    assert.deepEqual(parsed.relations[0].spec.columns, ['id', 'name']);
    assert.equal(parsed.relations[0].spec.relations[0].name, 'hackathons');
    assert.deepEqual(parsed.relations[0].spec.relations[0].spec.columns, ['id', 'title', 'slug']);
  });

  it('compiles filter predicates and PostgREST .or() expressions safely', () => {
    const params: any[] = [];
    const whereSql = compileFilters(
      [
        { type: 'cmp', col: 'is_active', op: '=', value: true },
        { type: 'is', col: 'parent_id', value: null },
        { type: 'in', col: 'id', values: [] },
        { type: 'or', expr: 'title.ilike.%dsa%,description.ilike.%dsa%' },
      ],
      params
    );

    assert.equal(
      whereSql,
      'WHERE "is_active" = $1 AND "parent_id" IS NULL AND 1 = 0 AND ("title" ILIKE $2 OR "description" ILIKE $3)'
    );
    assert.deepEqual(params, [true, '%dsa%', '%dsa%']);
  });

  it('compiles standalone .or() with nested in.(...) values', () => {
    const params: any[] = [];
    const sql = compileOrExpression('status.eq.published,role.in.(admin,organizer)', params);
    assert.equal(sql, '("status" = $1 OR "role" = ANY($2))');
    assert.deepEqual(params, ['published', ['admin', 'organizer']]);
  });

  it('serializes jsonb arrays/objects as JSON strings while preserving text[] arrays', () => {
    const topics = [{ name: 'Trees', units: 2 }];
    assert.equal(serializeColumnValue('jsonb', topics), JSON.stringify(topics));
    assert.deepEqual(serializeColumnValue('_text', ['dsa', 'graphs']), ['dsa', 'graphs']);
  });

  it('rejects unsafe SQL identifiers', () => {
    assert.equal(quoteIdent('created_at'), '"created_at"');
    assert.throws(() => quoteIdent('id; DROP TABLE profiles;--'));
  });
});

describe('docker SMTP email transport and mode switching', () => {
  it('switches cleanly between docker and resend email modes and skips placeholder Resend keys', () => {
    process.env.EMAIL_MODE = 'docker';
    assert.equal(getEmailMode(), 'docker');

    process.env.EMAIL_MODE = 'resend';
    assert.equal(getEmailMode(), 'resend');

    process.env.RESEND_API_KEY = 're_your_api_key_here';
    assert.equal(getResendClient(), null);

    process.env.RESEND_API_KEY = 're_test_valid_key_value_123456';
    assert.ok(getResendClient());
  });

  it('extracts bare addresses and encodes UTF-8 subjects in MIME messages', () => {
    assert.equal(extractEmailAddress('CampusCoder <admin@campuscoders.online>'), 'admin@campuscoders.online');
    assert.equal(extractEmailAddress('student@example.com'), 'student@example.com');

    const { raw, messageId } = buildMimeMessage({
      from: 'CampusCoder <admin@campuscoders.online>',
      to: ['student@example.com'],
      cc: ['org@example.com'],
      subject: '🎉 Welcome to CampusCoder',
      html: '<p>Hello!</p>',
      text: 'Hello!',
    });

    assert.ok(messageId.startsWith('<') && messageId.endsWith('>'));
    assert.match(raw, /Subject: =\?UTF-8\?B\?/);
    assert.match(raw, /Cc: org@example\.com/);
    assert.match(raw, /Content-Type: multipart\/alternative/);
  });

  it('dispatches email over SMTP when EMAIL_MODE=docker', async () => {
    const receivedCommands: string[] = [];
    let receivedBody = '';

    const server = net.createServer((socket) => {
      let readingData = false;
      let buffer = '';
      socket.write('220 localhost ESMTP MailpitMock\r\n');

      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        if (!readingData) {
          while (buffer.includes('\r\n')) {
            const idx = buffer.indexOf('\r\n');
            const line = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 2);
            receivedCommands.push(line);

            if (line.startsWith('EHLO')) socket.write('250-localhost\r\n250 OK\r\n');
            else if (line.startsWith('MAIL FROM:')) socket.write('250 2.1.0 Ok\r\n');
            else if (line.startsWith('RCPT TO:')) socket.write('250 2.1.5 Ok\r\n');
            else if (line === 'DATA') {
              readingData = true;
              socket.write('354 Start mail input\r\n');
              break;
            } else if (line === 'QUIT') {
              socket.write('221 Bye\r\n');
              socket.end();
              return;
            }
          }
        }
        if (readingData) {
          const endIdx = buffer.indexOf('\r\n.\r\n');
          if (endIdx !== -1) {
            receivedBody += buffer.slice(0, endIdx);
            buffer = buffer.slice(endIdx + 5);
            readingData = false;
            socket.write('250 2.0.0 Ok: queued\r\n');
            if (buffer.includes('QUIT\r\n')) {
              receivedCommands.push('QUIT');
              socket.write('221 Bye\r\n');
              socket.end();
            }
          }
        }
      });
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    assert.ok(address && typeof address === 'object');

    try {
      process.env.EMAIL_MODE = 'docker';
      process.env.DOCKER_SMTP_HOST = '127.0.0.1';
      process.env.DOCKER_SMTP_PORT = String(address.port);
      process.env.FROM_EMAIL = 'CampusCoder <admin@campuscoders.online>';

      const res = await sendAppEmail({
        to: 'student@campuscoder.edu',
        cc: 'lead@campuscoder.edu',
        bcc: 'audit@campuscoder.edu',
        subject: 'OTP Verification Code',
        html: '<p>Your code is <strong>123456</strong></p>',
        plainText: 'Your code is 123456',
      });

      assert.equal(res.success, true);
      assert.ok(receivedCommands.includes('MAIL FROM:<admin@campuscoders.online>'));
      assert.ok(receivedCommands.includes('RCPT TO:<student@campuscoder.edu>'));
      assert.ok(receivedCommands.includes('RCPT TO:<lead@campuscoder.edu>'));
      assert.ok(receivedCommands.includes('RCPT TO:<audit@campuscoder.edu>'));
      assert.match(receivedBody, /Subject: OTP Verification Code/);
      assert.doesNotMatch(receivedBody, /audit@campuscoder\.edu/);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
