import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getLocalAuthSecret, getLocalStorageDir, getPublicStorageBaseUrl } from '../utils/supabase/config';

const VALID_BUCKET_RE = /^[a-z0-9][a-z0-9._-]{0,62}$/i;

export const PUBLIC_STORAGE_BUCKETS = new Set([
  'banners',
  'community-banners',
  'documents',
  'avatars',
  'event-banners',
  'event-photos',
  'event-videos',
  'event-zips',
  'hackathon-submissions',
  'project-submissions',
  'notes-handbooks',
]);

export interface StoredFileMeta {
  contentType: string;
  cacheControl?: string;
  size: number;
  updatedAt: string;
}

export interface SignedStorageClaims {
  bucket: string;
  path: string;
  download?: string | boolean;
  exp: number;
}

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogg': 'video/ogg',
  '.mov': 'video/quicktime',
  '.zip': 'application/zip',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.txt': 'text/plain; charset=utf-8',
};

export function inferContentType(filePath: string, fallback = 'application/octet-stream'): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_BY_EXT[ext] || fallback;
}

export function normalizeObjectPath(rawPath: string): string {
  if (!rawPath || typeof rawPath !== 'string' || rawPath.includes('\0')) {
    throw new Error('Invalid storage path');
  }
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0 || segments.some((seg) => seg === '.' || seg === '..')) {
    throw new Error('Unsafe storage path');
  }
  return segments.join('/');
}

export function resolveSafeStoragePath(bucket: string, rawObjectPath: string): {
  bucketDir: string;
  filePath: string;
  metaPath: string;
  objectPath: string;
} {
  if (!VALID_BUCKET_RE.test(bucket)) {
    throw new Error('Invalid storage bucket');
  }
  const objectPath = normalizeObjectPath(rawObjectPath);
  const rootDir = path.resolve(getLocalStorageDir());
  const bucketDir = path.resolve(rootDir, bucket);
  const filePath = path.resolve(bucketDir, objectPath);

  if (!bucketDir.startsWith(`${rootDir}${path.sep}`) && bucketDir !== rootDir) {
    throw new Error('Bucket escapes storage root');
  }
  if (!filePath.startsWith(`${bucketDir}${path.sep}`)) {
    throw new Error('Object path escapes bucket directory');
  }

  return {
    bucketDir,
    filePath,
    metaPath: `${filePath}.meta.json`,
    objectPath,
  };
}

async function toBuffer(data: Buffer | Uint8Array | ArrayBuffer | string | Blob): Promise<Buffer> {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof Uint8Array) return Buffer.from(data);
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  if (typeof data === 'string') return Buffer.from(data, 'utf8');
  if (data && typeof (data as Blob).arrayBuffer === 'function') {
    return Buffer.from(await (data as Blob).arrayBuffer());
  }
  throw new Error('Unsupported upload payload type');
}

export function createSignedStorageToken(
  bucket: string,
  rawPath: string,
  expiresInSeconds: number,
  download?: string | boolean
): string {
  const objectPath = normalizeObjectPath(rawPath);
  const claims: SignedStorageClaims = {
    bucket,
    path: objectPath,
    ...(download !== undefined ? { download } : {}),
    exp: Math.floor(Date.now() / 1000) + Math.max(1, Math.floor(expiresInSeconds)),
  };

  const payloadSegment = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getLocalAuthSecret())
    .update(payloadSegment)
    .digest('base64url');

  return `${payloadSegment}.${sig}`;
}

export function verifySignedStorageToken(token: string | undefined | null): SignedStorageClaims | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadSegment, signatureSegment] = parts;
  if (!payloadSegment || !signatureSegment) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getLocalAuthSecret())
      .update(payloadSegment)
      .digest('base64url');

    const providedBuf = Buffer.from(signatureSegment, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      return null;
    }

    const claims = JSON.parse(Buffer.from(payloadSegment, 'base64url').toString('utf8')) as SignedStorageClaims;
    if (!claims?.bucket || !claims?.path || typeof claims.exp !== 'number') {
      return null;
    }
    if (claims.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    if (!VALID_BUCKET_RE.test(claims.bucket)) {
      return null;
    }
    normalizeObjectPath(claims.path);
    return claims;
  } catch {
    return null;
  }
}

export async function readLocalStorageFile(
  bucket: string,
  rawPath: string
): Promise<{ buffer: Buffer; meta: StoredFileMeta } | null> {
  try {
    const { filePath, metaPath, objectPath } = resolveSafeStoragePath(bucket, rawPath);
    const buffer = await fs.readFile(filePath);
    let meta: StoredFileMeta = {
      contentType: inferContentType(objectPath),
      size: buffer.byteLength,
      updatedAt: new Date().toISOString(),
    };

    try {
      const rawMeta = await fs.readFile(metaPath, 'utf8');
      const parsed = JSON.parse(rawMeta) as Partial<StoredFileMeta>;
      meta = {
        contentType: parsed.contentType || meta.contentType,
        cacheControl: parsed.cacheControl,
        size: buffer.byteLength,
        updatedAt: parsed.updatedAt || meta.updatedAt,
      };
    } catch {
      // Meta file is optional
    }

    return { buffer, meta };
  } catch {
    return null;
  }
}

export function encodePublicStorageUrl(bucket: string, objectPath: string): string {
  const safePath = normalizeObjectPath(objectPath)
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `${getPublicStorageBaseUrl()}/api/storage/public/${encodeURIComponent(bucket)}/${safePath}`;
}

export function createLocalStorageApi() {
  return {
    from(bucket: string) {
      return {
        async upload(
          rawPath: string,
          fileBody: Buffer | Uint8Array | ArrayBuffer | string | Blob,
          options?: { contentType?: string; cacheControl?: string; upsert?: boolean }
        ) {
          try {
            const { filePath, metaPath, objectPath } = resolveSafeStoragePath(bucket, rawPath);
            if (!options?.upsert) {
              try {
                await fs.access(filePath);
                return { data: null, error: { message: 'The resource already exists' } };
              } catch {
                // Does not exist; safe to write
              }
            }

            const buffer = await toBuffer(fileBody);
            await fs.mkdir(path.dirname(filePath), { recursive: true });
            await fs.writeFile(filePath, buffer);

            const meta: StoredFileMeta = {
              contentType: options?.contentType || inferContentType(objectPath),
              cacheControl: options?.cacheControl,
              size: buffer.byteLength,
              updatedAt: new Date().toISOString(),
            };
            await fs.writeFile(metaPath, JSON.stringify(meta), 'utf8');

            return { data: { path: objectPath, fullPath: `${bucket}/${objectPath}` }, error: null };
          } catch (err: any) {
            return { data: null, error: { message: err?.message || 'Local storage upload failed' } };
          }
        },

        async download(rawPath: string) {
          const loaded = await readLocalStorageFile(bucket, rawPath);
          if (!loaded) {
            return { data: null, error: { message: 'Object not found' } };
          }
          const bytes = new Uint8Array(loaded.buffer);
          return {
            data: new Blob([bytes], { type: loaded.meta.contentType }),
            error: null,
          };
        },

        async remove(paths: string[]) {
          const removed: Array<{ name: string }> = [];
          for (const item of paths || []) {
            try {
              const { filePath, metaPath, objectPath } = resolveSafeStoragePath(bucket, item);
              await fs.unlink(filePath).catch(() => {});
              await fs.unlink(metaPath).catch(() => {});
              removed.push({ name: objectPath });
            } catch {
              // Skip invalid paths
            }
          }
          return { data: removed, error: null };
        },

        getPublicUrl(rawPath: string) {
          const objectPath = normalizeObjectPath(rawPath);
          return {
            data: {
              publicUrl: encodePublicStorageUrl(bucket, objectPath),
            },
          };
        },

        async createSignedUrl(
          rawPath: string,
          expiresIn: number,
          options?: { download?: string | boolean }
        ) {
          try {
            const loaded = await readLocalStorageFile(bucket, rawPath);
            if (!loaded) {
              return { data: null, error: { message: 'Object not found' } };
            }
            const token = createSignedStorageToken(bucket, rawPath, expiresIn, options?.download);
            const signedUrl = `${getPublicStorageBaseUrl()}/api/storage/signed?token=${encodeURIComponent(token)}`;
            return { data: { signedUrl }, error: null };
          } catch (err: any) {
            return { data: null, error: { message: err?.message || 'Failed to create signed URL' } };
          }
        },
      };
    },
  };
}
