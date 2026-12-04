import crypto from 'node:crypto';
import { getLocalAuthSecret, getPublicStorageBaseUrl } from '../utils/supabase/config';
import { queryLocalPg } from './localPg';

const ACCESS_TOKEN_TTL_SECONDS = 60 * 60; // 1 hour
const REFRESH_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface LocalAuthUser {
  id: string;
  email: string;
  aud: string;
  role: string;
  email_confirmed_at: string | null;
  user_metadata: Record<string, any>;
  app_metadata: Record<string, any>;
  created_at: string;
  updated_at: string;
}

export interface LocalAuthSession {
  access_token: string;
  refresh_token: string;
  token_type: 'bearer';
  expires_in: number;
  expires_at: number;
  user: LocalAuthUser;
}

export interface LocalJwtPayload {
  sub: string;
  email: string;
  role: string;
  purpose?: string;
  user_metadata?: Record<string, any>;
  iat: number;
  exp: number;
}

export function hashLocalPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyLocalPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) {
    return false;
  }
  try {
    const expected = Buffer.from(expectedHex, 'hex');
    const actual = crypto.scryptSync(password, salt, 64);
    if (expected.length !== actual.length) {
      return false;
    }
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

export function signLocalJwt(
  payload: Omit<LocalJwtPayload, 'iat' | 'exp'>,
  ttlSeconds = ACCESS_TOKEN_TTL_SECONDS
): { token: string; exp: number } {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + ttlSeconds;
  const fullPayload: LocalJwtPayload = {
    ...payload,
    iat: now,
    exp,
  };

  const headerSegment = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadSegment = toBase64Url(JSON.stringify(fullPayload));
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const signature = crypto
    .createHmac('sha256', getLocalAuthSecret())
    .update(signingInput)
    .digest('base64url');

  return {
    token: `${signingInput}.${signature}`,
    exp,
  };
}

export function verifyLocalJwt(token: string | undefined | null): LocalJwtPayload | null {
  if (!token || typeof token !== 'string') {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }

  const [headerSegment, payloadSegment, signatureSegment] = parts;
  if (!headerSegment || !payloadSegment || !signatureSegment) {
    return null;
  }

  try {
    const header = JSON.parse(Buffer.from(headerSegment, 'base64url').toString('utf8'));
    if (header?.alg !== 'HS256') {
      return null;
    }

    const expectedSig = crypto
      .createHmac('sha256', getLocalAuthSecret())
      .update(`${headerSegment}.${payloadSegment}`)
      .digest('base64url');

    const providedBuf = Buffer.from(signatureSegment, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      return null;
    }

    const payload = JSON.parse(Buffer.from(payloadSegment, 'base64url').toString('utf8')) as LocalJwtPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!payload?.sub || typeof payload.exp !== 'number' || payload.exp <= now) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

function mapRowToAuthUser(row: any): LocalAuthUser {
  return {
    id: row.id,
    email: row.email,
    aud: 'authenticated',
    role: row.role || 'authenticated',
    email_confirmed_at: row.email_confirmed_at || null,
    user_metadata: row.raw_user_meta_data || {},
    app_metadata: row.raw_app_meta_data || { provider: 'email', providers: ['email'] },
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function createSessionForUser(userRow: any): Promise<LocalAuthSession> {
  const user = mapRowToAuthUser(userRow);
  const { token: accessToken, exp } = signLocalJwt({
    sub: user.id,
    email: user.email,
    role: 'authenticated',
    user_metadata: user.user_metadata,
  });

  const refreshToken = crypto.randomBytes(32).toString('hex');
  const refreshExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000).toISOString();

  await queryLocalPg(
    `INSERT INTO auth.refresh_tokens (user_id, token, expires_at) VALUES ($1, $2, $3)`,
    [user.id, refreshToken, refreshExpiresAt]
  );

  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    token_type: 'bearer',
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
    expires_at: exp,
    user,
  };
}

export function createLocalAuthApi() {
  return {
    async signInWithPassword(credentials: { email: string; password: string }) {
      const email = (credentials.email || '').trim().toLowerCase();
      const password = credentials.password || '';
      try {
        const res = await queryLocalPg(
          `SELECT * FROM auth.users WHERE lower(email) = lower($1) LIMIT 1`,
          [email]
        );
        const userRow = res.rows[0];
        if (!userRow || !verifyLocalPassword(password, userRow.encrypted_password)) {
          return {
            data: { user: null, session: null },
            error: { message: 'Invalid login credentials', status: 400 },
          };
        }

        const session = await createSessionForUser(userRow);
        return {
          data: { user: session.user, session },
          error: null,
        };
      } catch (err: any) {
        return {
          data: { user: null, session: null },
          error: { message: err?.message || 'Authentication query failed', status: 500 },
        };
      }
    },

    async getUser(accessToken?: string) {
      const payload = verifyLocalJwt(accessToken);
      if (!payload) {
        return {
          data: { user: null },
          error: { message: 'Invalid or expired JWT', status: 401 },
        };
      }

      try {
        const res = await queryLocalPg(
          `SELECT * FROM auth.users WHERE id = $1 LIMIT 1`,
          [payload.sub]
        );
        const userRow = res.rows[0];
        if (!userRow) {
          return {
            data: { user: null },
            error: { message: 'User not found', status: 401 },
          };
        }
        return {
          data: { user: mapRowToAuthUser(userRow) },
          error: null,
        };
      } catch (err: any) {
        return {
          data: { user: null },
          error: { message: err?.message || 'Failed to resolve user', status: 500 },
        };
      }
    },

    async refreshSession(params: { refresh_token: string }) {
      const refreshToken = (params?.refresh_token || '').trim();
      if (!refreshToken) {
        return {
          data: { user: null, session: null },
          error: { message: 'Missing refresh token', status: 400 },
        };
      }

      try {
        const res = await queryLocalPg(
          `SELECT rt.id AS rt_id, rt.expires_at AS rt_expires_at, rt.revoked AS rt_revoked, u.*
           FROM auth.refresh_tokens rt
           JOIN auth.users u ON u.id = rt.user_id
           WHERE rt.token = $1
           LIMIT 1`,
          [refreshToken]
        );
        const row = res.rows[0];
        if (!row || row.rt_revoked || new Date(row.rt_expires_at).getTime() <= Date.now()) {
          return {
            data: { user: null, session: null },
            error: { message: 'Invalid or expired refresh token', status: 401 },
          };
        }

        await queryLocalPg(`UPDATE auth.refresh_tokens SET revoked = true WHERE id = $1`, [row.rt_id]);
        const session = await createSessionForUser(row);
        return {
          data: { user: session.user, session },
          error: null,
        };
      } catch (err: any) {
        return {
          data: { user: null, session: null },
          error: { message: err?.message || 'Failed to refresh session', status: 500 },
        };
      }
    },

    admin: {
      async createUser(attributes: {
        email: string;
        password?: string;
        email_confirm?: boolean;
        user_metadata?: Record<string, any>;
        app_metadata?: Record<string, any>;
      }) {
        const email = (attributes.email || '').trim().toLowerCase();
        if (!email) {
          return { data: { user: null }, error: { message: 'Email is required', status: 400 } };
        }

        const encryptedPassword = attributes.password ? hashLocalPassword(attributes.password) : null;
        const confirmedAt = attributes.email_confirm ? new Date().toISOString() : null;
        const userMeta = JSON.stringify(attributes.user_metadata || {});
        const appMeta = JSON.stringify(
          attributes.app_metadata || { provider: 'email', providers: ['email'] }
        );

        try {
          const res = await queryLocalPg(
            `INSERT INTO auth.users (email, encrypted_password, email_confirmed_at, raw_user_meta_data, raw_app_meta_data)
             VALUES ($1, $2, $3, $4::jsonb, $5::jsonb)
             RETURNING *`,
            [email, encryptedPassword, confirmedAt, userMeta, appMeta],
            { role: 'service_role' }
          );
          const created = res.rows[0];
          return {
            data: { user: mapRowToAuthUser(created) },
            error: null,
          };
        } catch (err: any) {
          if (err?.code === '23505') {
            return {
              data: { user: null },
              error: { message: 'A user with this email address has already been registered', status: 422 },
            };
          }
          return {
            data: { user: null },
            error: { message: err?.message || 'Failed to create user', status: 500 },
          };
        }
      },

      async deleteUser(userId: string) {
        try {
          await queryLocalPg(
            `DELETE FROM auth.users WHERE id = $1`,
            [userId],
            { role: 'service_role' }
          );
          return { data: { user: null }, error: null };
        } catch (err: any) {
          return { data: { user: null }, error: { message: err?.message || 'Failed to delete user' } };
        }
      },

      async listUsers(params?: { page?: number; perPage?: number }) {
        const page = Math.max(1, params?.page ?? 1);
        const perPage = Math.max(1, Math.min(1000, params?.perPage ?? 50));
        const offset = (page - 1) * perPage;

        try {
          const res = await queryLocalPg(
            `SELECT * FROM auth.users ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
            [perPage, offset]
          );
          return {
            data: { users: res.rows.map(mapRowToAuthUser) },
            error: null,
          };
        } catch (err: any) {
          return {
            data: { users: [] },
            error: { message: err?.message || 'Failed to list users' },
          };
        }
      },

      async updateUserById(
        userId: string,
        attributes: {
          email?: string;
          password?: string;
          user_metadata?: Record<string, any>;
          app_metadata?: Record<string, any>;
        }
      ) {
        try {
          const sets: string[] = [];
          const values: any[] = [];
          let idx = 1;

          if (attributes.email !== undefined) {
            sets.push(`email = $${idx++}`);
            values.push(attributes.email.trim().toLowerCase());
          }
          if (attributes.password !== undefined) {
            sets.push(`encrypted_password = $${idx++}`);
            values.push(hashLocalPassword(attributes.password));
          }
          if (attributes.user_metadata !== undefined) {
            sets.push(`raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || $${idx++}::jsonb`);
            values.push(JSON.stringify(attributes.user_metadata));
          }
          if (attributes.app_metadata !== undefined) {
            sets.push(`raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || $${idx++}::jsonb`);
            values.push(JSON.stringify(attributes.app_metadata));
          }

          if (sets.length === 0) {
            const existing = await queryLocalPg(`SELECT * FROM auth.users WHERE id = $1 LIMIT 1`, [userId]);
            return {
              data: { user: existing.rows[0] ? mapRowToAuthUser(existing.rows[0]) : null },
              error: null,
            };
          }

          sets.push(`updated_at = timezone('utc'::text, now())`);
          values.push(userId);

          const res = await queryLocalPg(
            `UPDATE auth.users SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`,
            values,
            { role: 'service_role' }
          );
          if (!res.rows[0]) {
            return { data: { user: null }, error: { message: 'User not found', status: 404 } };
          }
          return {
            data: { user: mapRowToAuthUser(res.rows[0]) },
            error: null,
          };
        } catch (err: any) {
          return {
            data: { user: null },
            error: { message: err?.message || 'Failed to update user' },
          };
        }
      },

      async generateLink(params: {
        type: string;
        email: string;
        options?: { redirectTo?: string };
      }) {
        const email = (params.email || '').trim().toLowerCase();
        try {
          const res = await queryLocalPg(
            `SELECT * FROM auth.users WHERE lower(email) = lower($1) LIMIT 1`,
            [email]
          );
          const userRow = res.rows[0];
          if (!userRow) {
            return {
              data: { user: null, properties: null },
              error: { message: 'User not found', status: 404 },
            };
          }

          const { token } = signLocalJwt(
            {
              sub: userRow.id,
              email: userRow.email,
              role: 'authenticated',
              purpose: params.type || 'recovery',
            },
            15 * 60
          );

          const redirectBase = params.options?.redirectTo || `${getPublicStorageBaseUrl()}/reset-password`;
          const separator = redirectBase.includes('?') ? '&' : '?';
          const actionLink = `${redirectBase}${separator}access_token=${encodeURIComponent(token)}&type=${encodeURIComponent(params.type || 'recovery')}`;

          return {
            data: {
              user: mapRowToAuthUser(userRow),
              properties: {
                action_link: actionLink,
                email_otp: null,
                hashed_token: token,
                redirect_to: redirectBase,
                verification_type: params.type || 'recovery',
              },
            },
            error: null,
          };
        } catch (err: any) {
          return {
            data: { user: null, properties: null },
            error: { message: err?.message || 'Failed to generate link' },
          };
        }
      },
    },
  };
}
