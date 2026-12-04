import React from 'react';
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { randomUUID } from 'crypto';
import path from 'path';
import { z } from 'zod';
import { requireAuth, requireRole, type AuthedRequest } from '../middleware/auth';
import { createAdminClient } from '../utils/supabase/admin';
import { sendAppEmail } from '../lib/email';
import { backgroundQueue } from '../lib/queue';
import { ParticipantCertificateEmail } from '../components/emails/ParticipantCertificateEmail';
import { DEFAULT_COLLEGE } from '../lib/collegesHelper';
import { organizerCanAccessHackathon } from '../lib/hackathonScope';
import { getImageDimensions, renderCertificateSvg, type CertificateImageType } from '../lib/certificateGenerator';
import { validateMagicBytes } from '../lib/uploadSecurity';

const router = Router();
const bucketName = 'participant-certificates';
const signedUrlLifetimeSeconds = 60 * 60 * 24 * 7;
const uuidSchema = z.uuid();
const kindSchema = z.enum(['event', 'hackathon']);
const placementSchema = z.object({
  name_x: z.coerce.number().min(0).max(100),
  name_y: z.coerce.number().min(0).max(100),
  name_font_size_percent: z.coerce.number().min(1).max(10),
  name_color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

router.use(requireAuth, requireRole('admin', 'organizer'));

const templateUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (['image/png', 'image/jpeg'].includes(file.mimetype.toLowerCase())) {
      callback(null, true);
    } else {
      callback(new Error('Certificate templates must be PNG or JPG images.'));
    }
  },
});

function parseParams(req: Request) {
  const kind = kindSchema.safeParse(req.params.kind);
  const id = uuidSchema.safeParse(req.params.id);
  if (!kind.success || !id.success) return null;
  return { kind: kind.data, id: id.data };
}

async function loadSource(req: AuthedRequest, kind: 'event' | 'hackathon', id: string) {
  const supabase = createAdminClient();
  const table = kind === 'event' ? 'events' : 'hackathons';
  const { data, error } = await supabase
    .from(table)
    .select(kind === 'event' ? 'id, title, status, college' : 'id, title, status, college')
    .eq('id', id)
    .maybeSingle();

  if (error || !data) return { error: 'not_found' as const };

  const isAdmin = req.profile?.role === 'admin';
  if (kind === 'hackathon') {
    if (!organizerCanAccessHackathon(data.college, req.profile?.college, isAdmin)) {
      return { error: 'forbidden' as const };
    }
  } else if (!isAdmin) {
    const organizerCollege = (req.profile?.college || DEFAULT_COLLEGE).trim().toUpperCase();
    const eventCollege = (data.college || DEFAULT_COLLEGE).trim().toUpperCase();
    if (organizerCollege !== eventCollege) {
      return { error: 'forbidden' as const };
    }
  }

  return { data, error: null };
}

function sendSourceError(res: Response, error: 'not_found' | 'forbidden') {
  if (error === 'forbidden') {
    return res.status(403).json({ ok: false, error: 'You do not have permission to manage certificates for this event.' });
  }
  return res.status(404).json({ ok: false, error: 'Event or hackathon not found' });
}

async function createDownloadUrl(
  supabase: ReturnType<typeof createAdminClient>,
  storagePath: string,
  downloadName?: string
) {
  const { data, error } = await supabase.storage
    .from(bucketName)
    .createSignedUrl(
      storagePath,
      signedUrlLifetimeSeconds,
      downloadName ? { download: downloadName } : undefined
    );
  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Failed to create a certificate download link.');
  }
  return data.signedUrl;
}

router.get('/:kind/:id', async (req: AuthedRequest, res: Response) => {
  const params = parseParams(req);
  if (!params) return res.status(400).json({ ok: false, error: 'Invalid certificate request.' });

  const source = await loadSource(req, params.kind, params.id);
  if (source.error) return sendSourceError(res, source.error);

  const supabase = createAdminClient();
  const sourceColumn = params.kind === 'event' ? 'event_id' : 'hackathon_id';
  const [{ data: template, error: templateError }, { count, error: countError }] = await Promise.all([
    supabase
      .from('certificate_templates')
      .select('id, storage_path, name_x, name_y, name_font_size_percent, name_color')
      .eq(sourceColumn, params.id)
      .maybeSingle(),
    supabase
      .from('participant_certificates')
      .select('id', { count: 'exact', head: true })
      .eq(sourceColumn, params.id),
  ]);

  if (templateError || countError) {
    console.error('[Certificates] Failed to load template status:', templateError || countError);
    return res.status(500).json({ ok: false, error: 'Failed to load certificate settings.' });
  }

  let templateUrl: string | null = null;
  if (template) {
    try {
      templateUrl = await createDownloadUrl(supabase, template.storage_path);
    } catch (error) {
      console.error('[Certificates] Failed to create template preview URL:', error);
      return res.status(500).json({ ok: false, error: 'Failed to load certificate template preview.' });
    }
  }

  return res.json({
    ok: true,
    title: source.data.title,
    status: source.data.status,
    template: template ? { ...template, url: templateUrl } : null,
    certificate_count: count || 0,
  });
});

router.put('/:kind/:id/template', templateUpload.single('file'), async (req: AuthedRequest, res: Response) => {
  const params = parseParams(req);
  if (!params) return res.status(400).json({ ok: false, error: 'Invalid certificate request.' });

  const placement = placementSchema.safeParse(req.body);
  if (!placement.success) {
    return res.status(400).json({ ok: false, error: placement.error.issues[0].message });
  }

  const source = await loadSource(req, params.kind, params.id);
  if (source.error) return sendSourceError(res, source.error);

  const supabase = createAdminClient();
  const sourceColumn = params.kind === 'event' ? 'event_id' : 'hackathon_id';
  const { data: current, error: currentError } = await supabase
    .from('certificate_templates')
    .select('id, storage_path')
    .eq(sourceColumn, params.id)
    .maybeSingle();
  if (currentError) {
    return res.status(500).json({ ok: false, error: 'Failed to load current certificate template.' });
  }
  if (!req.file && !current) {
    return res.status(400).json({ ok: false, error: 'Upload a PNG or JPG certificate template first.' });
  }

  let newPath: string | null = null;
  if (req.file) {
    if (!validateMagicBytes(req.file.buffer, 'image')) {
      return res.status(400).json({ ok: false, error: 'The uploaded file is not a valid image.' });
    }

    const mimeType = req.file.mimetype.toLowerCase() as CertificateImageType;
    try {
      const { width, height } = getImageDimensions(req.file.buffer, mimeType);
      if (!width || !height || width > 10000 || height > 10000) {
        return res.status(400).json({ ok: false, error: 'Template dimensions must be between 1 and 10,000 pixels.' });
      }
    } catch (error) {
      return res.status(400).json({
        ok: false,
        error: error instanceof Error ? error.message : 'Invalid certificate template image.',
      });
    }

    const extension = mimeType === 'image/png' ? '.png' : '.jpg';
    newPath = `templates/${params.kind}/${params.id}/${randomUUID()}${extension}`;
    const { error: uploadError } = await supabase.storage.from(bucketName).upload(newPath, req.file.buffer, {
      contentType: mimeType,
      cacheControl: '3600',
      upsert: false,
    });
    if (uploadError) {
      console.error('[Certificates] Template upload failed:', uploadError.message);
      return res.status(500).json({ ok: false, error: 'Failed to store certificate template.' });
    }
  }

  const storagePath = newPath || current?.storage_path;
  if (!storagePath) {
    return res.status(400).json({ ok: false, error: 'Upload a PNG or JPG certificate template first.' });
  }
  const templateValues = {
    event_id: params.kind === 'event' ? params.id : null,
    hackathon_id: params.kind === 'hackathon' ? params.id : null,
    storage_path: storagePath,
    ...placement.data,
    updated_at: new Date().toISOString(),
  };
  const writeResult = current
    ? await supabase.from('certificate_templates').update(templateValues).eq('id', current.id)
    : await supabase.from('certificate_templates').insert(templateValues);

  if (writeResult.error) {
    if (newPath) await supabase.storage.from(bucketName).remove([newPath]);
    console.error('[Certificates] Template settings save failed:', writeResult.error.message);
    return res.status(500).json({ ok: false, error: 'Failed to save certificate settings.' });
  }

  if (newPath && current?.storage_path) {
    const { error: removeError } = await supabase.storage.from(bucketName).remove([current.storage_path]);
    if (removeError) console.warn('[Certificates] Old template cleanup failed:', removeError.message);
  }

  return res.json({ ok: true });
});

router.post('/:kind/:id/issue', async (req: AuthedRequest, res: Response) => {
  const params = parseParams(req);
  if (!params) return res.status(400).json({ ok: false, error: 'Invalid certificate request.' });

  const source = await loadSource(req, params.kind, params.id);
  if (source.error) return sendSourceError(res, source.error);
  if (source.data.status !== 'completed') {
    return res.status(400).json({ ok: false, error: 'Mark this event as completed before issuing certificates.' });
  }

  const supabase = createAdminClient();
  const sourceColumn = params.kind === 'event' ? 'event_id' : 'hackathon_id';
  const { data: template, error: templateError } = await supabase
    .from('certificate_templates')
    .select('storage_path, name_x, name_y, name_font_size_percent, name_color')
    .eq(sourceColumn, params.id)
    .maybeSingle();
  if (templateError) {
    return res.status(500).json({ ok: false, error: 'Failed to load certificate template.' });
  }
  if (!template) return res.status(400).json({ ok: false, error: 'Upload a certificate template first.' });

  let participants: Array<{ id: string; full_name: string; email: string }> = [];
  if (params.kind === 'event') {
    const { data, error } = await supabase
      .from('registrations')
      .select('id, full_name, email')
      .eq('event_id', params.id)
      .eq('attendance_status', 'attended');
    if (error) return res.status(500).json({ ok: false, error: 'Failed to load event attendees.' });
    participants = data || [];
  } else {
    const { data: teams, error: teamsError } = await supabase
      .from('hackathon_teams')
      .select('id')
      .eq('hackathon_id', params.id)
      .eq('status', 'registered');
    if (teamsError) return res.status(500).json({ ok: false, error: 'Failed to load hackathon teams.' });

    const teamIds = (teams || []).map((team) => team.id);
    if (teamIds.length) {
      const { data, error } = await supabase
        .from('hackathon_team_members')
        .select('id, full_name, email')
        .eq('hackathon_id', params.id)
        .eq('attendance_status', 'attended')
        .in('team_id', teamIds);
      if (error) return res.status(500).json({ ok: false, error: 'Failed to load hackathon attendees.' });
      participants = data || [];
    }
  }

  if (participants.length === 0) {
    return res.status(400).json({ ok: false, error: 'No participants are marked as attended.' });
  }

  const { data: templateFile, error: downloadError } = await supabase.storage
    .from(bucketName)
    .download(template.storage_path);
  if (downloadError || !templateFile) {
    console.error('[Certificates] Template download failed:', downloadError?.message);
    return res.status(500).json({ ok: false, error: 'Failed to read certificate template.' });
  }

  const templateBuffer = Buffer.from(await templateFile.arrayBuffer());
  const mimeType: CertificateImageType = path.extname(template.storage_path).toLowerCase() === '.png'
    ? 'image/png'
    : 'image/jpeg';
  const placement = {
    name_x: Number(template.name_x),
    name_y: Number(template.name_y),
    name_font_size_percent: Number(template.name_font_size_percent),
    name_color: template.name_color,
  };
  const { data: existing, error: existingError } = await supabase
    .from('participant_certificates')
    .select(params.kind === 'event' ? 'registration_id' : 'team_member_id')
    .eq(sourceColumn, params.id);
  if (existingError) return res.status(500).json({ ok: false, error: 'Failed to check existing certificates.' });

  const existingIds = new Set((existing || []).map((row: any) =>
    params.kind === 'event' ? row.registration_id : row.team_member_id
  ));
  const missingParticipants = participants.filter((participant) => !existingIds.has(participant.id));
  let queued = 0;

  try {
    for (const participant of missingParticipants) {
      const recipientEmail = participant.email.trim().toLowerCase();
      const recipientName = participant.full_name.trim();
      if (!recipientEmail || !recipientName) continue;

      const svg = renderCertificateSvg(templateBuffer, mimeType, recipientName, placement);
      const storagePath = `issued/${params.kind}/${params.id}/${randomUUID()}.svg`;
      const { error: uploadError } = await supabase.storage.from(bucketName).upload(storagePath, svg, {
        contentType: 'image/svg+xml',
        cacheControl: '3600',
        upsert: false,
      });
      if (uploadError) throw new Error('Failed to store a personalized certificate.');

      let downloadUrl: string;
      try {
        const safeTitle = source.data.title.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 100) || 'event';
        downloadUrl = await createDownloadUrl(supabase, storagePath, `${safeTitle}-certificate.svg`);
      } catch (error) {
        await supabase.storage.from(bucketName).remove([storagePath]);
        throw error;
      }

      const certificateValues = {
        event_id: params.kind === 'event' ? params.id : null,
        registration_id: params.kind === 'event' ? participant.id : null,
        hackathon_id: params.kind === 'hackathon' ? params.id : null,
        team_member_id: params.kind === 'hackathon' ? participant.id : null,
        recipient_email: recipientEmail,
        recipient_name: recipientName,
        storage_path: storagePath,
        email_status: 'queued' as const,
      };
      const { data: certificate, error: insertError } = await supabase
        .from('participant_certificates')
        .insert(certificateValues)
        .select('id')
        .maybeSingle();
      if (insertError || !certificate) {
        await supabase.storage.from(bucketName).remove([storagePath]);
        if (insertError?.code === '23505') continue;
        throw new Error('Failed to record a personalized certificate.');
      }

      const emailPayload = {
        certificateId: certificate.id,
        participantName: recipientName,
        recipientEmail,
        title: source.data.title,
        downloadUrl,
      };
      backgroundQueue.add(
        `participant_certificate_${certificate.id}`,
        emailPayload,
        async (emailData) => {
          const result = await sendAppEmail({
            to: emailData.recipientEmail,
            subject: `Your certificate for ${emailData.title}`,
            react: (
              <ParticipantCertificateEmail
                participantName={emailData.participantName}
                eventTitle={emailData.title}
                certificateUrl={emailData.downloadUrl}
              />
            ),
            plainText: `Hello ${emailData.participantName}, your certificate for ${emailData.title} is ready: ${emailData.downloadUrl}`,
          });
          if (!result.success) {
            await supabase
              .from('participant_certificates')
              .update({ email_status: 'failed' })
              .eq('id', emailData.certificateId);
            throw new Error('Certificate email could not be delivered.');
          }

          const { error: updateError } = await supabase
            .from('participant_certificates')
            .update({ email_status: 'sent', email_sent_at: new Date().toISOString() })
            .eq('id', emailData.certificateId);
          if (updateError) throw new Error('Certificate was emailed but delivery status could not be saved.');
        },
        3
      );
      queued += 1;
    }
  } catch (error) {
    console.error('[Certificates] Issuing certificates failed:', error);
    return res.status(500).json({
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to issue certificates.',
      queued,
    });
  }

  return res.json({
    ok: true,
    eligible_count: participants.length,
    issued_count: queued,
    already_issued_count: participants.length - queued,
    email_count: queued,
  });
});

router.use((error: any, _req: Request, res: Response, next: any) => {
  if (error instanceof multer.MulterError) {
    return res.status(400).json({
      ok: false,
      error: error.code === 'LIMIT_FILE_SIZE' ? 'Certificate templates must be 5 MB or smaller.' : error.message,
    });
  }
  if (error) {
    return res.status(400).json({ ok: false, error: error.message || 'Certificate request failed.' });
  }
  next();
});

export { router as certificatesRouter };
