import { createAdminClient } from '../utils/supabase/admin';

const BUCKET_DEFAULTS: Record<string, { public: boolean; fileSizeLimit: number; allowedMimeTypes?: string[] }> = {
  banners: {
    public: true,
    fileSizeLimit: 10 * 1024 * 1024,
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif'],
  },
  'community-banners': {
    public: true,
    fileSizeLimit: 5 * 1024 * 1024,
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
  },
  avatars: {
    public: true,
    fileSizeLimit: 5 * 1024 * 1024,
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'],
  },
  'event-photos': {
    public: true,
    fileSizeLimit: 10 * 1024 * 1024,
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'],
  },
  'event-videos': {
    public: true,
    fileSizeLimit: 50 * 1024 * 1024,
    allowedMimeTypes: ['video/mp4', 'video/webm', 'video/quicktime'],
  },
  'event-zips': {
    public: true,
    fileSizeLimit: 50 * 1024 * 1024,
    allowedMimeTypes: ['application/zip', 'application/x-zip-compressed'],
  },
  documents: {
    public: true,
    fileSizeLimit: 50 * 1024 * 1024,
  },
  'hackathon-submissions': {
    public: true,
    fileSizeLimit: 50 * 1024 * 1024,
  },
};

function isBucketNotFoundError(err: any): boolean {
  const msg = String(err?.message || err || '').toLowerCase();
  const status = String(err?.statusCode || err?.status || '');
  return msg.includes('bucket not found') || msg.includes('not found') && status === '404';
}

/**
 * Upload a buffer to Supabase Storage (or Local Storage in DATABASE_MODE=local),
 * creating the target public bucket automatically if a fresh Supabase project lacks it.
 */
export async function uploadToSupabaseBucket(
  bucketName: string,
  objectPath: string,
  buffer: Buffer,
  contentType: string,
  options?: { upsert?: boolean; cacheControl?: string }
): Promise<{ publicUrl: string | null; error: string | null }> {
  const supabase = createAdminClient();
  const uploadOpts = {
    cacheControl: options?.cacheControl ?? '3600',
    upsert: Boolean(options?.upsert),
    contentType,
  };

  let { error } = await supabase.storage.from(bucketName).upload(objectPath, buffer, uploadOpts);

  if (error && isBucketNotFoundError(error) && typeof (supabase.storage as any).createBucket === 'function') {
    const spec = BUCKET_DEFAULTS[bucketName] || { public: true, fileSizeLimit: 50 * 1024 * 1024 };
    const { error: createErr } = await (supabase.storage as any).createBucket(bucketName, {
      public: spec.public,
      fileSizeLimit: spec.fileSizeLimit,
      ...(spec.allowedMimeTypes ? { allowedMimeTypes: spec.allowedMimeTypes } : {}),
    });

    if (!createErr || String(createErr.message || '').toLowerCase().includes('already exists')) {
      const retry = await supabase.storage.from(bucketName).upload(objectPath, buffer, uploadOpts);
      error = retry.error;
    }
  }

  if (error) {
    return { publicUrl: null, error: error.message || 'Storage upload failed' };
  }

  const { data } = supabase.storage.from(bucketName).getPublicUrl(objectPath);
  return { publicUrl: data.publicUrl, error: null };
}
