import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import multer from 'multer';
import path from 'path';
import convert from 'heic-convert';
import { requireAuth, invalidateAuthSession, type AuthedRequest } from '../middleware/auth';
import { createUserClient, getUserAccessToken } from '../middleware/auth';
import { createAdminClient } from '../utils/supabase/admin';
import { clearSessionCookies } from '../lib/session';
import { isAllowedImageBuffer } from '../lib/uploadSecurity';
import { recordSecurityEvent, securityAudit } from '../lib/security/auditLog';
import { ensureCollegeExists } from '../lib/collegesHelper';

const router = Router();

router.use(requireAuth);

const profileSchema = z.object({
  full_name: z.string().min(2, 'Name must be at least 2 characters').max(100).optional(),
  college: z.string().min(2, 'College name is required').max(150).optional(),
  branch: z.string().min(2, 'Branch is required').max(100).optional(),
  year: z.string().min(1, 'Year is required').optional(),
  avatar_url: z.string().url().or(z.literal('')).nullable().optional(),
});

router.get('/', async (req: AuthedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ ok: false, error: 'Authentication required' });
  }

  const supabase = createUserClient(getUserAccessToken(req) || '');
  const admin = createAdminClient();
  const [profileResult, registrationsResult, hackathonMemberships, certificateResult] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', req.user.id).single(),
    supabase
      .from('registrations')
      .select('*, events(*)')
      .eq('email', req.user.email || '')
      .order('registered_at', { ascending: false }),
    admin
      .from('hackathon_team_members')
      .select('id, role, attendance_status, team_id, hackathon_id, hackathon_teams(id, name, team_size, status, hackathons(id, title, slug, starts_at, ends_at, status, college))')
      .eq('user_id', req.user.id),
    admin
      .from('participant_certificates')
      .select('id, event_id, hackathon_id, recipient_name, storage_path, created_at')
      .eq('recipient_email', (req.user.email || '').trim().toLowerCase())
      .order('created_at', { ascending: false }),
  ]);

  if (profileResult.error) {
    return res.status(500).json({ ok: false, error: 'Failed to load profile' });
  }
  if (certificateResult.error) {
    console.error('[Me] Failed to load participant certificates:', certificateResult.error.message);
    return res.status(500).json({ ok: false, error: 'Failed to load certificates' });
  }

  const certificates = certificateResult.data || [];
  const eventIds = Array.from(new Set(certificates.map((certificate) => certificate.event_id).filter(Boolean))) as string[];
  const hackathonIds = Array.from(new Set(certificates.map((certificate) => certificate.hackathon_id).filter(Boolean))) as string[];
  const [eventsResult, hackathonsResult] = await Promise.all([
    eventIds.length
      ? admin.from('events').select('id, title, slug').in('id', eventIds)
      : Promise.resolve({ data: [], error: null }),
    hackathonIds.length
      ? admin.from('hackathons').select('id, title, slug').in('id', hackathonIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (eventsResult.error || hackathonsResult.error) {
    console.error('[Me] Failed to load certificate event details:', eventsResult.error || hackathonsResult.error);
    return res.status(500).json({ ok: false, error: 'Failed to load certificate event details' });
  }

  const eventsById = new Map((eventsResult.data || []).map((event) => [event.id, event]));
  const hackathonsById = new Map((hackathonsResult.data || []).map((hackathon) => [hackathon.id, hackathon]));
  const certificateRows = await Promise.all(certificates.map(async (certificate) => {
    const { data, error } = await admin.storage
      .from('participant-certificates')
      .createSignedUrl(certificate.storage_path, 60 * 60, {
        download: `${(certificate.recipient_name || 'certificate').replace(/[^a-z0-9_-]+/gi, '_')}-certificate.svg`,
      });
    if (error || !data?.signedUrl) {
      console.error('[Me] Failed to create certificate download URL:', error?.message);
      throw new Error('Failed to create a certificate download link.');
    }

    return {
      id: certificate.id,
      recipient_name: certificate.recipient_name,
      created_at: certificate.created_at,
      download_url: data.signedUrl,
      event: certificate.event_id ? eventsById.get(certificate.event_id) || null : null,
      hackathon: certificate.hackathon_id ? hackathonsById.get(certificate.hackathon_id) || null : null,
    };
  })).catch((error) => {
    console.error('[Me] Certificate download URL error:', error);
    return null;
  });
  if (!certificateRows) {
    return res.status(500).json({ ok: false, error: 'Failed to create certificate download links' });
  }

  return res.json({
    ok: true,
    profile: profileResult.data,
    registrations: registrationsResult.error ? [] : registrationsResult.data,
    hackathon_teams: hackathonMemberships.error ? [] : hackathonMemberships.data || [],
    certificates: certificateRows,
  });
});

router.get('/security', async (req: AuthedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ ok: false, error: 'Authentication required' });
  }
  const events = await securityAudit.list(req.user.id, 20);
  return res.json({ ok: true, events });
});

router.post('/security/revoke', async (req: AuthedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ ok: false, error: 'Authentication required' });
  }
  await recordSecurityEvent(req, req.user.id, 'session_revoked');
  const accessToken = getUserAccessToken(req);
  if (accessToken) {
    await invalidateAuthSession(accessToken);
  }
  clearSessionCookies(res);
  return res.json({ ok: true });
});

router.put('/', async (req: Request, res: Response) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: parsed.error.issues[0].message });
  }

  const authedReq = req as AuthedRequest;
  if (!authedReq.user) {
    return res.status(401).json({ ok: false, error: 'Authentication required' });
  }

  const supabase = createUserClient(getUserAccessToken(authedReq) || '');

  if (parsed.data.college) {
    await ensureCollegeExists(parsed.data.college);
  }

  // Build update object — only include avatar_url if it was explicitly provided
  const updateData: Record<string, any> = { ...parsed.data };

  const { error } = await (supabase
    .from('profiles') as any)
    .update(updateData)
    .eq('id', authedReq.user.id);

  if (error) {
    // Graceful fallback if avatar_url column doesn't exist yet
    if (error.code === '42703' || error.message?.includes('avatar_url')) {
      const fallback = { ...updateData };
      delete fallback.avatar_url;
      const { error: fallbackErr } = await (supabase
        .from('profiles') as any)
        .update(fallback)
        .eq('id', authedReq.user.id);
      if (fallbackErr) {
        return res.status(500).json({ ok: false, error: 'Failed to update profile' });
      }
      await recordSecurityEvent(authedReq, authedReq.user.id, 'profile_update');
      return res.json({ ok: true });
    }
    return res.status(500).json({ ok: false, error: 'Failed to update profile' });
  }
  await recordSecurityEvent(authedReq, authedReq.user.id, 'profile_update');
  return res.json({ ok: true });
});

// ---------- Avatar Upload ----------

const ALLOWED_AVATAR_MIMES = new Set([
  'image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif',
  'image/avif', 'image/heic', 'image/heif', 'image/bmp',
  'application/octet-stream',
]);

const ALLOWED_AVATAR_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.heic', '.heif', '.bmp',
]);

function isAllowedAvatarFile(file: Express.Multer.File) {
  if (ALLOWED_AVATAR_MIMES.has(file.mimetype.toLowerCase())) return true;
  const ext = path.extname(file.originalname).toLowerCase();
  return ALLOWED_AVATAR_EXTS.has(ext);
}

function avatarExt(mimetype: string, originalName?: string) {
  if (originalName) {
    const ext = path.extname(originalName).toLowerCase().replace('.', '');
    if (['avif', 'webp', 'png', 'jpg', 'jpeg', 'gif', 'bmp'].includes(ext)) {
      return ext === 'jpeg' ? 'jpg' : ext;
    }
  }
  const mime = mimetype.toLowerCase();
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpg';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/gif') return 'gif';
  if (mime === 'image/avif') return 'avif';
  if (mime === 'image/bmp') return 'bmp';
  return 'jpg';
}

const avatarStorage = multer.memoryStorage();
const avatarUpload = multer({
  storage: avatarStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max for avatars
  fileFilter: (_req, file, cb) => {
    if (isAllowedAvatarFile(file)) {
      cb(null, true);
    } else {
      cb(new Error('Only PNG, JPG, WEBP, GIF, AVIF, HEIC, HEIF, BMP images are allowed for avatars'));
    }
  },
});

router.post('/avatar', avatarUpload.single('file'), async (req: Request, res: Response) => {
  const authedReq = req as AuthedRequest;
  if (!authedReq.user) {
    return res.status(401).json({ ok: false, error: 'Authentication required' });
  }

  if (!req.file) {
    return res.status(400).json({ ok: false, error: 'No image file uploaded' });
  }

  // Process HEIC/HEIF conversion
  let buffer = req.file.buffer;
  let mimetype = req.file.mimetype;
  let originalname = req.file.originalname;

  const isHeic = /\.(heic|heif)$/i.test(originalname) ||
    mimetype.toLowerCase() === 'image/heic' ||
    mimetype.toLowerCase() === 'image/heif';

  if (isHeic) {
    try {
      const outputBuffer = await convert({
        buffer: buffer,
        format: 'JPEG',
        quality: 0.92,
      });
      buffer = Buffer.from(outputBuffer);
      mimetype = 'image/jpeg';
      originalname = originalname.replace(/\.(heic|heif)$/i, '.jpg');
    } catch (heicErr: any) {
      console.warn('[Avatar] HEIC conversion fallback:', heicErr.message);
    }
  }

  if (!isAllowedImageBuffer(buffer)) {
    return res.status(400).json({ ok: false, error: 'File content does not match an allowed image type.' });
  }

  const ext = avatarExt(mimetype, originalname);
  const userId = authedReq.user.id;
  const bucketName = 'avatars';
  const fileName = `${userId}/${Date.now()}.${ext}`;
  let avatarUrl = '';

  try {
    const supabaseAdmin = createAdminClient();
    const { error: uploadError } = await supabaseAdmin.storage
      .from(bucketName)
      .upload(fileName, buffer, {
        cacheControl: '3600',
        upsert: true,
        contentType: mimetype,
      });

    if (uploadError) {
      console.error('[Avatar] Supabase Storage upload failed:', uploadError.message);
      return res.status(500).json({ ok: false, error: 'Could not upload profile picture to Supabase Storage.' });
    }

    const { data } = supabaseAdmin.storage.from(bucketName).getPublicUrl(fileName);
    avatarUrl = data.publicUrl;
    const { error: updateError } = await supabaseAdmin
      .from('profiles')
      .update({ avatar_url: avatarUrl })
      .eq('id', userId);

    if (updateError) {
      const { error: cleanupError } = await supabaseAdmin.storage.from(bucketName).remove([fileName]);
      console.error('[Avatar] Could not save avatar URL to profile:', updateError.message);
      if (cleanupError) {
        console.warn('[Avatar] Could not remove uploaded file after profile update failed:', cleanupError.message);
      }
      return res.status(500).json({
        ok: false,
        error: 'Could not save your profile picture. Ensure the latest Supabase migrations are applied and try again.',
      });
    }
  } catch (err) {
    console.error('[Avatar] Supabase Storage operation failed:', err);
    return res.status(500).json({
      ok: false,
      error: 'Could not save your profile picture to Supabase Storage.',
    });
  }

  await recordSecurityEvent(authedReq, userId, 'avatar_update');

  return res.json({
    ok: true,
    url: avatarUrl,
    provider: 'supabase',
  });
});

// Multer error handler for avatar upload
router.use((err: any, _req: Request, res: Response, next: any) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ ok: false, error: 'Avatar image must be under 5MB.' });
    }
    return res.status(400).json({ ok: false, error: err.message });
  }
  if (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Avatar upload failed' });
  }
  next();
});

const regIdSchema = z.uuid('Invalid registration id');

router.delete('/registrations/:id', async (req: Request, res: Response) => {
  const parsed = regIdSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: parsed.error.issues[0].message });
  }

  const authedReq = req as AuthedRequest;
  if (!authedReq.user) {
    return res.status(401).json({ ok: false, error: 'Authentication required' });
  }

  const supabase = createUserClient(getUserAccessToken(authedReq) || '');
  const { error } = await supabase
    .from('registrations')
    .delete()
    .eq('id', parsed.data)
    .eq('email', authedReq.user.email || '');

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to cancel registration' });
  }
  return res.json({ ok: true });
});

export { router as meRouter };
