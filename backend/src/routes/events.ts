import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { createAnonClient, getOptionalSession, type AuthedRequest } from '../middleware/auth';
import { createAdminClient } from '../utils/supabase/admin';
import { registrationSchema } from '../lib/validation';
import { sendRegistrationEmails } from '../lib/registrationEmails';
import { cacheRoute, appCache } from '../lib/cache';
import { registrationRateLimiter } from '../middleware/rateLimit';
import { ensureCollegeExists, DEFAULT_COLLEGE } from '../lib/collegesHelper';
import { canViewEvent } from '../lib/campusScope';

const router = Router();

function sanitizeText(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

import { getAllClubs, getDefaultClub } from '../lib/clubsHelper';
import { DEFAULT_CLUB_ID } from '../constants/clubs';

function matchesCollege(evCollege: string | null | undefined, targetCollege: string | null | undefined): boolean {
  if (!targetCollege || targetCollege === 'all') return true;
  const evCol = (evCollege || DEFAULT_COLLEGE).trim().toUpperCase();
  const targetCol = targetCollege.trim().toUpperCase();
  return evCol === targetCol;
}

router.get('/', cacheRoute(60, ['events'], 30), async (req: Request, res: Response) => {
  const supabase = createAnonClient();
  const { profile } = await getOptionalSession(req as AuthedRequest, res);
  const _isSuperadmin = profile?.role === 'admin';
  const collegeParam = (req.query.college as string | undefined)?.trim();

  const { data, error } = await supabase
    .from('events')
    .select('*')
    .in('status', ['published', 'completed', 'cancelled'])
    .order('date', { ascending: true });

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to load events' });
  }

  const allClubs = await getAllClubs();
  const clubsMap = new Map(allClubs.map(c => [c.id, c]));
  const defaultClub = getDefaultClub();

  // Students see only their campus. Organizers see only their own club.
  // Admins see every campus. Anonymous visitors can still pass ?college=.
  let events = (data || []).filter((ev: any) => canViewEvent(profile, ev));
  if ((!profile || profile.role === 'admin') && collegeParam && collegeParam !== 'all') {
    events = events.filter((ev: any) => matchesCollege(ev.college, collegeParam));
  }

  events = events.map((ev: any) => {
    const clubId = ev.club_id || DEFAULT_CLUB_ID;
    return {
      ...ev,
      college: ev.college || DEFAULT_COLLEGE,
      club_id: clubId,
      club: clubsMap.get(clubId) || defaultClub,
    };
  });

  const clubParam = req.query.club as string | undefined;
  if (clubParam) {
    events = events.filter((ev: any) =>
      ev.club_id === clubParam || ev.club?.slug === clubParam
    );
  }

  return res.json({ ok: true, events });
});

router.get('/featured', cacheRoute(60, ['events'], 30), async (req: Request, res: Response) => {
  const supabase = createAnonClient();
  const { profile } = await getOptionalSession(req as AuthedRequest, res);
  const collegeParam = (req.query.college as string | undefined)?.trim();
  const today = new Date().toISOString().split('T')[0];

  const targetCollege = (!profile || profile.role === 'admin') && collegeParam && collegeParam !== 'all'
    ? collegeParam
    : null;

  const [featuredResult, pastResult] = await Promise.all([
    supabase
      .from('events')
      .select('*')
      .eq('status', 'published')
      .gte('date', today)
      .order('date', { ascending: true }),
    supabase
      .from('events')
      .select('*')
      .eq('status', 'completed')
      .order('date', { ascending: false }),
  ]);

  if (featuredResult.error || pastResult.error) {
    return res.status(500).json({ ok: false, error: 'Failed to load events' });
  }

  let featured = (featuredResult.data || []).filter((ev: any) => canViewEvent(profile, ev));
  let past = (pastResult.data || []).filter((ev: any) => canViewEvent(profile, ev));

  if (targetCollege) {
    featured = featured.filter((ev: any) => matchesCollege(ev.college, targetCollege));
    past = past.filter((ev: any) => matchesCollege(ev.college, targetCollege));
  }

  featured = featured.map((ev: any) => ({ ...ev, college: ev.college || DEFAULT_COLLEGE }));
  past = past.map((ev: any) => ({ ...ev, college: ev.college || DEFAULT_COLLEGE }));

  return res.json({
    ok: true,
    featured: featured.slice(0, 1),
    pastEvents: past.slice(0, 3),
  });
});

router.get('/archive', cacheRoute(120, ['events'], 60), async (req: Request, res: Response) => {
  const supabase = createAnonClient();
  const { profile } = await getOptionalSession(req as AuthedRequest, res);
  const collegeParam = (req.query.college as string | undefined)?.trim();

  const { data, error } = await supabase
    .from('events')
    .select('*, registrations (id)')
    .eq('status', 'completed')
    .order('date', { ascending: false });

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to load archive' });
  }

  let events: any[] = ((data || []) as any[]).filter((ev) => canViewEvent(profile, ev));
  const targetCollege = (!profile || profile.role === 'admin') && collegeParam && collegeParam !== 'all'
    ? collegeParam
    : null;

  if (targetCollege) {
    events = events.filter((ev: any) => matchesCollege(ev.college, targetCollege));
  }

  events = events.map((ev: any) => ({
    ...ev,
    college: ev.college || DEFAULT_COLLEGE,
  }));

  return res.json({ ok: true, events });
});

router.get('/workshops', cacheRoute(60, ['events'], 30), async (req: Request, res: Response) => {
  const supabase = createAnonClient();
  const { profile } = await getOptionalSession(req as AuthedRequest, res);
  const collegeParam = (req.query.college as string | undefined)?.trim();

  const { data, error } = await supabase
    .from('events')
    .select('*')
    .eq('event_type', 'workshop')
    .in('status', ['published', 'completed'])
    .order('date', { ascending: false });

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to load workshops' });
  }

  let events = (data || []).filter((ev: any) => canViewEvent(profile, ev));
  if ((!profile || profile.role === 'admin') && collegeParam && collegeParam !== 'all') {
    events = events.filter((ev: any) => matchesCollege(ev.college, collegeParam));
  }

  events = events.map((ev: any) => ({
    ...ev,
    college: ev.college || DEFAULT_COLLEGE,
  }));

  return res.json({ ok: true, events });
});

router.get('/options', cacheRoute(60, ['events'], 30), async (req: Request, res: Response) => {
  const supabase = createAnonClient();
  const { profile } = await getOptionalSession(req as AuthedRequest, res);
  const { data, error } = await supabase
    .from('events')
    .select('id, title, date, start_time, end_time, college, club_id')
    .eq('status', 'published')
    .order('date', { ascending: true });

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to load events' });
  }
  const events = (data || []).filter((ev) => canViewEvent(profile, ev));
  return res.json({ ok: true, events });
});

router.get('/slug/:slug', cacheRoute(60, ['events'], 30), async (req: Request, res: Response) => {
  const supabase = createAnonClient();
  const { profile } = await getOptionalSession(req as AuthedRequest, res);
  const { data, error } = await supabase
    .from('events')
    .select('*, event_owners (*)')
    .eq('slug', req.params.slug)
    .in('status', ['published', 'completed', 'cancelled'])
    .single();

  if (error || !data) {
    return res.status(404).json({ ok: false, error: 'Event not found' });
  }

  const allClubs = await getAllClubs();
  const clubsMap = new Map(allClubs.map(c => [c.id, c]));
  const defaultClub = getDefaultClub();
  if (!canViewEvent(profile, data as { college?: string | null; club_id?: string | null })) {
    return res.status(404).json({ ok: false, error: 'Event not found' });
  }

  const clubId = (data as any).club_id || DEFAULT_CLUB_ID;
  const club = clubsMap.get(clubId) || defaultClub;

  return res.json({
    ok: true,
    event: {
      ...(data as Record<string, any>),
      club_id: clubId,
      club,
    },
  });
});

router.get('/slug/:slug/related', cacheRoute(60, ['events'], 30), async (req: Request, res: Response) => {
  const supabase = createAnonClient();
  const { profile } = await getOptionalSession(req as AuthedRequest, res);
  const { data, error } = await supabase
    .from('events')
    .select('*')
    .eq('status', 'published')
    .neq('slug', req.params.slug)
    .limit(12);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to load related events' });
  }
  const events = (data || []).filter((ev) => canViewEvent(profile, ev)).slice(0, 2);
  return res.json({ ok: true, events });
});

router.get('/community-links', cacheRoute(180, ['community_links'], 60), async (_req: Request, res: Response) => {
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from('community_links')
      .select('*')
      .eq('is_active', true)
      .order('platform', { ascending: true });

    if (error) {
      console.warn('[Events] Supabase community_links notice:', error.message);
      return res.json({ ok: true, links: [] });
    }
    return res.json({ ok: true, links: data || [] });
  } catch (err: any) {
    console.warn('[Events] Error loading community links:', err?.message || err);
    return res.json({ ok: true, links: [] });
  }
});

router.get('/announcements/latest', cacheRoute(60, ['announcements'], 30), async (_req: Request, res: Response) => {
  const supabase = createAnonClient();
  const { data, error } = await supabase
    .from('announcements')
    .select('*, events(title, slug)')
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to load announcement' });
  }
  return res.json({ ok: true, announcement: data || null });
});

const eventIdSchema = z.uuid('Invalid event identifier.');

router.post('/registrations', registrationRateLimiter, async (req: Request, res: Response) => {
  const { eventId } = req.body as { eventId?: string };

  const eventIdValidation = eventIdSchema.safeParse(eventId);
  if (!eventIdValidation.success) {
    return res.status(400).json({ ok: false, error: eventIdValidation.error.issues[0].message });
  }
  const validatedEventId = eventIdValidation.data;

  const payloadValidation = registrationSchema.safeParse(req.body);
  if (!payloadValidation.success) {
    return res.status(400).json({ ok: false, error: payloadValidation.error.issues[0].message });
  }

  const supabase = createAnonClient();
  const data = payloadValidation.data;
  const email = data.email.toLowerCase().trim();

  const { data: event, error: eventError } = await supabase
    .from('events')
    .select('id, title, date, start_time, end_time, mode, registration_deadline, status, event_type, meeting_link, short_description')
    .eq('id', validatedEventId)
    .single();

  if (eventError || !event) {
    return res.status(400).json({ ok: false, error: 'This event is not available for public registration.' });
  }

  if (event.status !== 'published') {
    return res.status(400).json({ ok: false, error: 'Registration is closed for this event.' });
  }

  const now = new Date();
  const eventDate = new Date(`${event.date}T23:59:59`);
  if (event.registration_deadline && new Date(event.registration_deadline) < now) {
    return res.status(400).json({ ok: false, error: 'The registration deadline has passed for this event.' });
  }
  if (eventDate < now) {
    return res.status(400).json({ ok: false, error: 'Registration is closed because this event date has passed.' });
  }

  const sanitizedData = {
    full_name: sanitizeText(data.fullName.trim()),
    email,
    phone: data.phone.trim(),
    college: sanitizeText(data.college.trim()),
    branch: sanitizeText(data.branch.trim()),
    year: data.year,
    coding_level: data.codingLevel,
    preferred_language: data.preferredLanguage,
    reason_to_join: data.reasonToJoin ? sanitizeText(data.reasonToJoin.trim()) : null,
    event_id: validatedEventId,
    attendance_status: 'registered' as const,
  };

  // Persist college in central colleges directory
  await ensureCollegeExists(sanitizedData.college);

  // Attempt atomic database registration with row locks and capacity enforcement
  const { error: rpcError } = await (supabase.rpc as any)('register_student_atomic', {
    p_event_id: validatedEventId,
    p_full_name: sanitizedData.full_name,
    p_email: email,
    p_phone: sanitizedData.phone,
    p_college: sanitizedData.college,
    p_branch: sanitizedData.branch,
    p_year: sanitizedData.year,
    p_coding_level: sanitizedData.coding_level,
    p_preferred_language: sanitizedData.preferred_language,
    p_reason_to_join: sanitizedData.reason_to_join,
  });

  if (rpcError) {
    if (rpcError.message?.includes('DUPLICATE_REGISTRATION') || rpcError.code === '23505') {
      return res.status(409).json({ ok: false, error: 'This email is already registered for this event.' });
    }
    if (rpcError.message?.includes('CAPACITY_EXCEEDED')) {
      return res.status(409).json({ ok: false, error: 'Registration closed: Event capacity limit has been reached.' });
    }
    if (rpcError.message?.includes('EVENT_CLOSED')) {
      return res.status(400).json({ ok: false, error: 'Registration for this event is closed or deadline has passed.' });
    }

    // Fallback direct insert if RPC not yet migrated in database
    const { data: duplicateCheck } = await supabase
      .from('registrations')
      .select('id')
      .eq('event_id', validatedEventId)
      .eq('email', email)
      .limit(1);

    if (duplicateCheck && duplicateCheck.length > 0) {
      return res.status(409).json({ ok: false, error: 'This email is already registered for this event.' });
    }

    const { error: insertError } = await supabase
      .from('registrations')
      .insert(sanitizedData);

    if (insertError) {
      if (insertError.code === '23505') {
        return res.status(409).json({ ok: false, error: 'Duplicate registration detected.' });
      }
      console.error('Database insertion error:', insertError);
      return res.status(500).json({ ok: false, error: 'A system error occurred during registration. Please try again.' });
    }
  }

  // Non-blocking background email dispatch via background queue
  try {
    void sendRegistrationEmails(
      {
        full_name: sanitizedData.full_name,
        email: sanitizedData.email,
        phone: sanitizedData.phone,
        college: sanitizedData.college,
        branch: sanitizedData.branch,
        year: sanitizedData.year,
        coding_level: sanitizedData.coding_level,
        preferred_language: sanitizedData.preferred_language,
      },
      {
        title: event.title,
        date: event.date,
        start_time: event.start_time,
        end_time: event.end_time,
        mode: event.mode,
        event_type: event.event_type,
        meeting_link: event.meeting_link,
        short_description: event.short_description,
      }
    );
  } catch (emailErr) {
    console.error('Non-critical: Background email dispatch notification:', emailErr);
  }

  appCache.invalidateTags(['events', 'admin_analytics']).catch(() => {});
  return res.json({ ok: true, success: true });
});

export { router as eventsRouter };
