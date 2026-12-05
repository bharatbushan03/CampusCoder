import { Router, type Request, type Response } from 'express';
import { z } from 'zod';

// Lenient UUID regex — accepts zero-version UUIDs used as hardcoded club IDs
const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidSchema = z.string().regex(uuidRegex, 'Invalid id');
import { requireAuth, requireRole, type AuthedRequest } from '../middleware/auth';
import { createAdminClient } from '../utils/supabase/admin';
import type { Database } from '../types/database.types';
import { appCache } from '../lib/cache';
import {
  announcementSchema,
  communityLinkSchema,
  eventSchema,
  resourceSchema,
  competitionSchema,
  noteSchema,
  noteFolderSchema,
  batchNotesSchema,
} from '../lib/validation';
import { deleteAzure, upsertAzure, upsertManyAzure } from '../lib/azureDb';
import { getAllClubs, getDefaultClub } from '../lib/clubsHelper';
import { DEFAULT_CLUB_ID } from '../constants/clubs';
import { ensureCollegeExists, DEFAULT_COLLEGE } from '../lib/collegesHelper';
import { canViewClub, canViewEvent, canViewProject } from '../lib/campusScope';
import { getSystemTelemetry } from '../lib/systemMonitor';
import { adminHackathonsRouter } from './adminHackathons';

const router = Router();

router.use(requireAuth, requireRole('admin', 'organizer'));
router.use('/hackathons', adminHackathonsRouter);

function sanitizeText(text: string) {
  if (!text) return text;
  return text.trim();
}



const isColumnMissingErr = (err: any) =>
  err &&
  (err.code === '42703' ||
    err.code === 'PGRST204' ||
    err.code === 'PGRST205' ||
    err.code?.startsWith('PGRST') ||
    err.message?.includes('schema cache') ||
    err.message?.includes('videos') ||
    err.message?.includes('club_id') ||
    err.message?.includes('photos_zip_url'));

const speakerSchema = z.object({
  id: z.string().optional().nullable(),
  event_id: z.string().optional().nullable(),
  name: z.string().optional().nullable(),
  role: z.string().optional().nullable(),
  email: z.string().optional().nullable(),
  bio: z.string().optional().nullable(),
  profile_image_url: z.string().optional().nullable(),
});

function extractValidSpeakers(speakersRaw: any): Array<{
  name: string;
  role: string | null;
  email: string | null;
  bio: string | null;
  profile_image_url: string | null;
}> {
  if (!Array.isArray(speakersRaw)) return [];
  const parsed = z.array(speakerSchema).safeParse(speakersRaw);
  const list = parsed.success ? parsed.data : speakersRaw;
  return list
    .filter((s: any) => s && typeof s.name === 'string' && s.name.trim().length > 0)
    .map((s: any) => ({
      name: sanitizeText(s.name)!,
      role: s.role ? sanitizeText(s.role) : null,
      email: s.email ? s.email.toLowerCase().trim() : null,
      bio: s.bio ? sanitizeText(s.bio) : null,
      profile_image_url: s.profile_image_url || null,
    }));
}

const idSchema = uuidSchema;

const studentProfileUpdateSchema = z.object({
  full_name: z.string().min(2, 'Name must be at least 2 characters').max(100).optional(),
  college: z.string().max(150).optional().nullable(),
  branch: z.string().max(100).optional().nullable(),
  year: z.string().max(20).optional().nullable(),
  club_id: uuidSchema.optional().nullable(),
  role: z.enum(['student', 'admin', 'organizer']).optional(),
});

// ---------- Dashboard overview & Analytics ----------

router.get('/overview', async (req: AuthedRequest, res: Response) => {
  const supabase = createAdminClient();
  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const [eventsResult, registrationsResult, studentsResult, announcementsResult, linksResult] =
    await Promise.all([
      supabase.from('events').select('*').order('date', { ascending: false }),
      supabase
        .from('registrations')
        .select('*, events(title, club_id, college)')
        .order('registered_at', { ascending: false }),
      supabase.from('profiles').select('id, club_id, college').eq('role', 'student'),
      supabase
        .from('announcements')
        .select('*, events(title)')
        .order('created_at', { ascending: false }),
      supabase.from('community_links').select('*'),
    ]);

  if (eventsResult.error || registrationsResult.error) {
    return res.status(500).json({ ok: false, error: 'Failed to load admin data' });
  }

  const allClubs = await getAllClubs();
  const clubsMap = new Map(allClubs.map(c => [c.id, c]));
  const defaultClub = getDefaultClub();

  let eventsData = eventsResult.data || [];
  let regsData = registrationsResult.data || [];
  let studentProfiles = studentsResult.data || [];

  if (req.profile?.role === 'organizer') {
    eventsData = eventsData.filter((ev: any) => canViewEvent(req.profile, ev));
    const visibleEventIds = new Set(eventsData.map((ev: any) => ev.id));
    regsData = regsData.filter((r: any) => visibleEventIds.has(r.event_id));
    studentProfiles = studentProfiles.filter((s: any) => (s.college || DEFAULT_COLLEGE).trim().toUpperCase() === userCollege.trim().toUpperCase());
  } else if (!isGlobalAdmin) {
    eventsData = eventsData.filter((ev: any) => (ev.college || DEFAULT_COLLEGE).trim().toUpperCase() === userCollege.trim().toUpperCase());
    regsData = regsData.filter((r: any) => (r.events?.college || DEFAULT_COLLEGE).trim().toUpperCase() === userCollege.trim().toUpperCase());
    studentProfiles = studentProfiles.filter((s: any) => (s.college || DEFAULT_COLLEGE).trim().toUpperCase() === userCollege.trim().toUpperCase());
  }
  const totalStudentCount = studentProfiles.length;

  const enrichedEvents = eventsData.map((ev: any) => {
    const clubId = ev.club_id || DEFAULT_CLUB_ID;
    return {
      ...ev,
      club_id: clubId,
      club: clubsMap.get(clubId) || defaultClub,
      can_edit: isGlobalAdmin || (ev.college || DEFAULT_COLLEGE).trim().toUpperCase() === userCollege.trim().toUpperCase(),
    };
  });

  return res.json({
    ok: true,
    events: enrichedEvents,
    registrations: regsData,
    studentCount: totalStudentCount,
    announcements: announcementsResult.error ? [] : announcementsResult.data,
    communityLinks: linksResult.error ? [] : linksResult.data,
    club: !isGlobalAdmin && req.profile?.club_id ? (clubsMap.get(req.profile.club_id) || defaultClub) : null,
    scopedClub: !isGlobalAdmin && req.profile?.club_id ? (clubsMap.get(req.profile.club_id) || defaultClub) : null,
    isGlobalAdmin,
  });
});

router.get('/analytics', async (req: AuthedRequest, res: Response) => {
  const supabase = createAdminClient();
  const isGlobalAdmin = req.profile?.role === 'admin';
  // Admin does NOT belong to any club — they have global access
  const userClubId = isGlobalAdmin ? null : (req.profile?.club_id || DEFAULT_CLUB_ID);
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const requestedDays = Number(req.query.days);
  const span = [7, 30, 90, 365].includes(requestedDays) ? requestedDays : 30;
  const cacheKey = `admin_analytics:${span}:${req.profile?.role || 'admin'}:${userCollege}:${userClubId || 'all'}`;
  const cached = await appCache.get<any>(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  const [profilesRes, eventsRes, registrationsRes, allClubs] = await Promise.all([
    supabase.from('profiles').select('id, full_name, email, role, college, branch, year, club_id, created_at').order('created_at', { ascending: false }),
    supabase.from('events').select('id, title, slug, event_type, mode, date, status, created_at, club_id, college').order('date', { ascending: false }),
    supabase.from('registrations').select('id, full_name, email, college, branch, year, coding_level, preferred_language, attendance_status, registered_at, event_id').order('registered_at', { ascending: false }),
    getAllClubs(),
  ]);

  if (profilesRes.error || eventsRes.error || registrationsRes.error) {
    console.error('[Admin analytics] query failed', {
      profiles: profilesRes.error?.message || profilesRes.error,
      events: eventsRes.error?.message || eventsRes.error,
      registrations: registrationsRes.error?.message || registrationsRes.error,
    });
  }

  const clubsMap = new Map(allClubs.map((c) => [c.id, c]));
  const defaultClub = getDefaultClub();

  let profiles = profilesRes.error ? [] : (profilesRes.data || []);
  let events = eventsRes.error ? [] : (eventsRes.data || []);
  let registrations = registrationsRes.error ? [] : (registrationsRes.data || []);

  if (req.profile?.role === 'organizer') {
    events = events.filter((ev: any) => canViewEvent(req.profile, ev));
    const visibleEventIds = new Set(events.map((e: any) => e.id));
    registrations = registrations.filter((r: any) => visibleEventIds.has(r.event_id));
    profiles = profiles.filter((p: any) => p.role === 'student' && (p.college || DEFAULT_COLLEGE).trim().toUpperCase() === userCollege.trim().toUpperCase());
  } else if (!isGlobalAdmin) {
    events = events.filter((ev: any) => (ev.college || DEFAULT_COLLEGE).trim().toUpperCase() === userCollege.trim().toUpperCase());
    const collegeEventIds = new Set(events.map((e: any) => e.id));
    registrations = registrations.filter((r: any) => collegeEventIds.has(r.event_id));
    profiles = profiles.filter((p: any) => p.role === 'student' && (p.college || DEFAULT_COLLEGE).trim().toUpperCase() === userCollege.trim().toUpperCase());
  }

  const studentProfiles = profiles.filter((p) => p.role === 'student');
  const adminProfiles = isGlobalAdmin ? profiles.filter((p) => p.role === 'admin') : [];
  const organizerProfiles = profiles.filter((p) => {
    if (p.role !== 'organizer') return false;
    if (isGlobalAdmin) return true;
    if (req.profile?.role === 'organizer') return p.club_id === req.profile.club_id;
    return (p.college || DEFAULT_COLLEGE).trim().toUpperCase() === userCollege.trim().toUpperCase();
  });

  const totalRegistrations = registrations.length;
  const attendedCount = registrations.filter((r) => r.attendance_status === 'attended').length;
  const attendanceRate = totalRegistrations > 0 ? Math.round((attendedCount / totalRegistrations) * 100) : 0;

  // 1. Timeline for the requested window, plus the previous window for change %.
  const dateMap: Record<string, { date: string; registrations: number; signups: number; events: number }> = {};
  const today = new Date();
  const dayKey = (value: Date) => value.toISOString().slice(0, 10);
  for (let i = span - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const dateStr = dayKey(d);
    dateMap[dateStr] = { date: dateStr, registrations: 0, signups: 0, events: 0 };
  }
  const currentStart = new Date(today);
  currentStart.setDate(today.getDate() - (span - 1));
  const previousStart = new Date(today);
  previousStart.setDate(today.getDate() - (span * 2 - 1));
  const currentKey = dayKey(currentStart);
  const previousKey = dayKey(previousStart);
  const todayKey = dayKey(today);
  const windowOf = (iso: string | null | undefined) => {
    if (!iso) return null;
    const key = new Date(iso).toISOString().slice(0, 10);
    if (key >= currentKey && key <= todayKey) return 'current' as const;
    if (key >= previousKey && key < currentKey) return 'previous' as const;
    return null;
  };
  const windowCounts = {
    students: { current: 0, previous: 0 },
    events: { current: 0, previous: 0 },
    communities: { current: 0, previous: 0 },
    registrations: { current: 0, previous: 0 },
  };

  registrations.forEach((r) => {
    const d = r.registered_at ? new Date(r.registered_at).toISOString().slice(0, 10) : '';
    if (dateMap[d]) dateMap[d].registrations++;
    const bucket = windowOf(r.registered_at);
    if (bucket) windowCounts.registrations[bucket]++;
  });

  studentProfiles.forEach((p) => {
    const d = p.created_at ? new Date(p.created_at).toISOString().slice(0, 10) : '';
    if (dateMap[d]) dateMap[d].signups++;
    const bucket = windowOf(p.created_at);
    if (bucket) windowCounts.students[bucket]++;
  });

  events.forEach((ev) => {
    const d = ev.created_at ? new Date(ev.created_at).toISOString().slice(0, 10) : '';
    if (dateMap[d]) dateMap[d].events++;
    const bucket = windowOf(ev.created_at);
    if (bucket) windowCounts.events[bucket]++;
  });

  allClubs.forEach((club) => {
    const bucket = windowOf(club.created_at);
    if (bucket) windowCounts.communities[bucket]++;
  });

  const changePercent = (current: number, previous: number) => {
    if (previous === 0) return current === 0 ? 0 : 100;
    return Math.round(((current - previous) / previous) * 1000) / 10;
  };

  const timeline = Object.values(dateMap);

  // 2. Events by Type
  const eventTypeCounts: Record<string, number> = {};
  events.forEach((ev) => {
    const t = ev.event_type || 'workshop';
    eventTypeCounts[t] = (eventTypeCounts[t] || 0) + 1;
  });
  const eventsByType = Object.entries(eventTypeCounts).map(([type, count]) => ({
    type: type.replace('_', ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
    count,
  }));

  // 3. Events by Status
  const eventStatusCounts: Record<string, number> = {};
  events.forEach((ev) => {
    const s = ev.status || 'draft';
    eventStatusCounts[s] = (eventStatusCounts[s] || 0) + 1;
  });
  const eventsByStatus = Object.entries(eventStatusCounts).map(([status, count]) => ({
    status: status.charAt(0).toUpperCase() + status.slice(1),
    count,
  }));

  // 4. Top Events Performance
  const eventStatsMap: Record<string, { event: string; eventId: string; date: string; type: string; count: number; attended: number }> = {};
  events.forEach((ev) => {
    eventStatsMap[ev.id] = {
      event: ev.title,
      eventId: ev.id,
      date: ev.date,
      type: ev.event_type,
      count: 0,
      attended: 0,
    };
  });

  registrations.forEach((r) => {
    if (eventStatsMap[r.event_id]) {
      eventStatsMap[r.event_id].count++;
      if (r.attendance_status === 'attended') {
        eventStatsMap[r.event_id].attended++;
      }
    }
  });

  const topEvents = Object.values(eventStatsMap)
    .sort((a, b) => b.count - a.count)
    .slice(0, 8)
    .map((e) => ({
      ...e,
      rate: e.count > 0 ? Math.round((e.attended / e.count) * 100) : 0,
    }));

  // 5. Top Colleges
  const collegeCounts: Record<string, number> = {};
  profiles.forEach((p) => {
    if (p.college && p.college.trim()) {
      const c = p.college.trim();
      collegeCounts[c] = (collegeCounts[c] || 0) + 1;
    }
  });
  registrations.forEach((r) => {
    if (r.college && r.college.trim() && !profiles.some((p) => p.email === r.email)) {
      const c = r.college.trim();
      collegeCounts[c] = (collegeCounts[c] || 0) + 1;
    }
  });

  const topColleges = Object.entries(collegeCounts)
    .map(([college, count]) => ({ college, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  // 6. Branch Breakdown
  const branchCounts: Record<string, number> = {};
  profiles.forEach((p) => {
    if (p.branch && p.branch.trim()) {
      const b = p.branch.trim();
      branchCounts[b] = (branchCounts[b] || 0) + 1;
    }
  });
  const topBranches = Object.entries(branchCounts)
    .map(([branch, count]) => ({ branch, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  // 7. Academic Year Breakdown
  const yearCounts: Record<string, number> = {};
  profiles.forEach((p) => {
    if (p.year && p.year.trim()) {
      const y = `Year ${p.year.trim()}`;
      yearCounts[y] = (yearCounts[y] || 0) + 1;
    }
  });
  const yearDistribution = Object.entries(yearCounts).map(([year, count]) => ({ year, count }));

  // 8. Coding Levels & Preferred Languages
  const levelCounts: Record<string, number> = {};
  const langCounts: Record<string, number> = {};
  registrations.forEach((r) => {
    if (r.coding_level) {
      const lvl = r.coding_level.charAt(0).toUpperCase() + r.coding_level.slice(1);
      levelCounts[lvl] = (levelCounts[lvl] || 0) + 1;
    }
    if (r.preferred_language) {
      const lang = r.preferred_language.trim();
      langCounts[lang] = (langCounts[lang] || 0) + 1;
    }
  });

  const codingLevels = Object.entries(levelCounts).map(([level, count]) => ({ level, count }));
  const preferredLanguages = Object.entries(langCounts)
    .map(([language, count]) => ({ language, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  // 9. Recent Activity Feed
  const recentRegistrations = registrations.slice(0, 6).map((r) => ({
    id: r.id,
    type: 'registration' as const,
    name: r.full_name || r.email,
    email: r.email,
    event: eventStatsMap[r.event_id]?.event || 'Campus Event',
    time: r.registered_at,
    status: r.attendance_status,
  }));

  const recentSignups = profiles.slice(0, 6).map((p) => ({
    id: p.id,
    type: 'signup' as const,
    name: p.full_name || p.email,
    email: p.email,
    college: p.college,
    role: p.role,
    time: p.created_at,
  }));

  const payload = {
    ok: true,
    summary: {
      totalStudents: studentProfiles.length,
      totalAdmins: adminProfiles.length,
      totalOrganizers: organizerProfiles.length,
      totalEvents: events.length,
      publishedEvents: events.filter((e) => e.status === 'published').length,
      completedEvents: events.filter((e) => e.status === 'completed').length,
      totalRegistrations,
      attendedCount,
      attendanceRate,
      activeCommunities: allClubs.filter((club) => club.is_active !== false).length,
    },
    changes: {
      students: changePercent(windowCounts.students.current, windowCounts.students.previous),
      events: changePercent(windowCounts.events.current, windowCounts.events.previous),
      communities: changePercent(windowCounts.communities.current, windowCounts.communities.previous),
      registrations: changePercent(windowCounts.registrations.current, windowCounts.registrations.previous),
    },
    rangeDays: span,
    timeline,
    eventsByType,
    eventsByStatus,
    topEvents,
    topColleges,
    topBranches,
    yearDistribution,
    codingLevels,
    preferredLanguages,
    recentRegistrations,
    recentSignups,
    isGlobalAdmin,
    scopedClub: !isGlobalAdmin && userClubId ? (clubsMap.get(userClubId) || defaultClub) : null,
  };

  await appCache.set(cacheKey, payload, 30, ['analytics', 'events', 'registrations']);
  return res.json(payload);
});

// ---------- Events ----------

router.get('/events', async (req: AuthedRequest, res: Response) => {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('events')
    .select('*')
    .order('date', { ascending: false });

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to load events' });
  }

  const allClubs = await getAllClubs();
  const clubsMap = new Map(allClubs.map(c => [c.id, c]));
  const defaultClub = getDefaultClub();

  const isGlobalAdmin = req.profile?.role === 'admin';

  let rawEvents = data || [];
  if (!isGlobalAdmin) {
    rawEvents = rawEvents.filter((ev: any) => canViewEvent(req.profile, ev));
  }

  const enrichedEvents = rawEvents.map((ev: any) => {
    const clubId = ev.club_id || DEFAULT_CLUB_ID;
    const club = clubsMap.get(clubId) || defaultClub;
    const canEdit = canViewEvent(req.profile, ev);
    return {
      ...ev,
      club_id: clubId,
      club,
      can_edit: canEdit,
    };
  });

  return res.json({ ok: true, events: enrichedEvents });
});

router.get('/events/options', async (_req: Request, res: Response) => {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('events')
    .select('id, title')
    .order('date', { ascending: false });

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to load events' });
  }
  return res.json({ ok: true, events: data });
});

router.get('/events/:id', async (req: AuthedRequest, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid event id' });
  }

  const supabase = createAdminClient();
  const { data: event, error } = await supabase
    .from('events')
    .select('*')
    .eq('id', parsed.data)
    .single();

  if (error || !event) {
    return res.status(404).json({ ok: false, error: 'Event not found' });
  }

  const allClubs = await getAllClubs();
  const clubsMap = new Map(allClubs.map(c => [c.id, c]));
  const defaultClub = getDefaultClub();
  const clubId = (event as any).club_id || DEFAULT_CLUB_ID;
  const club = clubsMap.get(clubId) || defaultClub;

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;
  const eventCollege = (event as any).college || DEFAULT_COLLEGE;

  if (!canViewEvent(req.profile, { college: eventCollege, club_id: (event as any).club_id })) {
    return res.status(403).json({
      ok: false,
      error: req.profile?.role === 'organizer'
        ? 'You can only view events for your own club.'
        : 'You do not have permission to view or manage events from another campus.',
    });
  }

  const { data: owners } = await supabase
    .from('event_owners')
    .select('*')
    .eq('event_id', parsed.data);

  const canEdit = isGlobalAdmin || eventCollege.trim().toUpperCase() === userCollege.trim().toUpperCase();

  return res.json({
    ok: true,
    event: {
      ...event,
      club_id: clubId,
      club,
      can_edit: canEdit,
    },
    owners: owners || [],
  });
});

router.post('/events', async (req: AuthedRequest, res: Response) => {
  const payload = req.body.payload ?? req.body;
  const speakersRaw = req.body.speakers ?? [];

  const validation = eventSchema.safeParse(payload);
  if (!validation.success) {
    return res.status(400).json({ ok: false, error: validation.error.issues[0].message });
  }

  const validSpeakers = extractValidSpeakers(speakersRaw);

  const data = validation.data;
  const adminId = req.user?.id;
  const isGlobalAdmin = req.profile?.role === 'admin';
  // Admin does NOT belong to any club — they must specify one explicitly
  const userClubId = isGlobalAdmin ? null : (req.profile?.club_id || DEFAULT_CLUB_ID);
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  if (isGlobalAdmin && (!data.college || data.college.trim().toUpperCase() === 'ALL' || data.college.trim().toUpperCase() === 'ALL CAMPUSES')) {
    return res.status(400).json({ ok: false, error: 'A specific campus is required for workshops. Workshops cannot be created globally without selecting a campus.' });
  }

  // Organizers can only create events for their own club & college; admins can assign any club & college
  const clubIdToAssign = isGlobalAdmin ? (data.club_id || DEFAULT_CLUB_ID) : (userClubId || DEFAULT_CLUB_ID);
  const collegeToAssign = isGlobalAdmin ? data.college : userCollege;

  await ensureCollegeExists(collegeToAssign);

  const supabase = createAdminClient();
  const sanitizedEvent = {
    ...data,
    club_id: clubIdToAssign,
    college: collegeToAssign,
    title: sanitizeText(data.title),
    short_description: data.short_description ? sanitizeText(data.short_description) : null,
    full_description: data.full_description ? sanitizeText(data.full_description) : null,
    banner_url: data.banner_url || null,
    videos: data.videos || [],
    photos_zip_url: data.photos_zip_url || null,
    created_by: adminId,
  };

  let insertedEvent: any = null;
  let eventError: any = null;

  const insertRes = await supabase
    .from('events')
    .insert(sanitizedEvent)
    .select()
    .single();

  insertedEvent = insertRes.data;
  eventError = insertRes.error;

  // Graceful fallback if database migration for photos, videos, photos_zip_url, or club_id has not been applied yet
  if (isColumnMissingErr(eventError)) {
    console.warn('[Admin] new columns missing in public.events table or schema cache not reloaded. Retrying insert without new columns.');
    const fallbackEvent = { ...sanitizedEvent };
    delete (fallbackEvent as any).photos;
    delete (fallbackEvent as any).videos;
    delete (fallbackEvent as any).photos_zip_url;
    delete (fallbackEvent as any).club_id;
    const retryRes = await supabase
      .from('events')
      .insert(fallbackEvent)
      .select()
      .single();
    insertedEvent = retryRes.data;
    eventError = retryRes.error;
  }

  if (eventError) {
    if (eventError.code === '23505') {
      return res.status(409).json({ ok: false, error: 'An event with this slug already exists. Please choose a unique slug.' });
    }
    return res.status(500).json({ ok: false, error: eventError.message });
  }
  if (!insertedEvent) {
    return res.status(500).json({ ok: false, error: 'Event insertion failed.' });
  }

  if (validSpeakers.length > 0) {
    const speakersToInsert = validSpeakers.map((s) => ({
      event_id: insertedEvent.id,
      name: s.name,
      role: s.role,
      email: s.email,
      bio: s.bio,
      profile_image_url: s.profile_image_url,
    }));

    const { error: speakersError } = await supabase.from('event_owners').insert(speakersToInsert);
    if (speakersError) {
      console.error('Failed to insert event owners:', speakersError);
    }
  }

  appCache.invalidateTags(['events']);
  return res.json({ ok: true, success: true, eventId: insertedEvent.id });
});

router.put('/events/:id', async (req: AuthedRequest, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid event id' });
  }

  const supabase = createAdminClient();
  const { data: existingEvent, error: fetchErr } = await supabase
    .from('events')
    .select('id, club_id, college')
    .eq('id', parsed.data)
    .single();

  if (fetchErr || !existingEvent) {
    return res.status(404).json({ ok: false, error: 'Event not found' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  // Admin does NOT belong to any club
  const userClubId = isGlobalAdmin ? null : (req.profile?.club_id || DEFAULT_CLUB_ID);
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;
  const eventClubId = existingEvent.club_id || DEFAULT_CLUB_ID;
  const eventCollege = existingEvent.college || DEFAULT_COLLEGE;

  if (!canViewEvent(req.profile, { college: eventCollege, club_id: existingEvent.club_id })) {
    return res.status(403).json({
      ok: false,
      error: 'You can only edit events for your own campus club.',
    });
  }

  const payload = req.body.payload ?? req.body;
  const speakersRaw = req.body.speakers ?? [];

  const validation = eventSchema.safeParse(payload);
  if (!validation.success) {
    return res.status(400).json({ ok: false, error: validation.error.issues[0].message });
  }

  const validSpeakers = extractValidSpeakers(speakersRaw);

  const data = validation.data;

  if (isGlobalAdmin && data.college && (data.college.trim().toUpperCase() === 'ALL' || data.college.trim().toUpperCase() === 'ALL CAMPUSES')) {
    return res.status(400).json({ ok: false, error: 'A specific campus is required for workshops. Workshops cannot be assigned globally.' });
  }

  const clubIdToSave = isGlobalAdmin ? (data.club_id || eventClubId) : (userClubId || DEFAULT_CLUB_ID);
  const collegeToSave = isGlobalAdmin ? (data.college || eventCollege) : userCollege;

  await ensureCollegeExists(collegeToSave);

  const sanitizedEvent = {
    ...data,
    club_id: clubIdToSave,
    college: collegeToSave,
    title: sanitizeText(data.title),
    short_description: data.short_description ? sanitizeText(data.short_description) : null,
    full_description: data.full_description ? sanitizeText(data.full_description) : null,
    banner_url: data.banner_url || null,
    videos: data.videos || [],
    photos_zip_url: data.photos_zip_url || null,
  };

  let updateError: any = null;
  const updateRes = await supabase
    .from('events')
    .update(sanitizedEvent)
    .eq('id', parsed.data);
  updateError = updateRes.error;

  if (isColumnMissingErr(updateError)) {
    console.warn('[Admin] columns missing in public.events table or schema cache not reloaded. Retrying update without new columns.');
    const fallbackEvent = { ...sanitizedEvent };
    delete (fallbackEvent as any).photos;
    delete (fallbackEvent as any).videos;
    delete (fallbackEvent as any).photos_zip_url;
    delete (fallbackEvent as any).club_id;
    const retryUpdate = await supabase
      .from('events')
      .update(fallbackEvent)
      .eq('id', parsed.data);
    updateError = retryUpdate.error;
  }

  if (updateError) {
    if (updateError.code === '23505') {
      return res.status(409).json({ ok: false, error: 'An event with this slug already exists. Please choose a unique slug.' });
    }
    return res.status(500).json({ ok: false, error: updateError.message });
  }

  await supabase.from('event_owners').delete().eq('event_id', parsed.data);

  if (validSpeakers.length > 0) {
    const speakersToInsert = validSpeakers.map((s) => ({
      event_id: parsed.data,
      name: s.name,
      role: s.role,
      email: s.email,
      bio: s.bio,
      profile_image_url: s.profile_image_url,
    }));

    await supabase.from('event_owners').insert(speakersToInsert);
  }

  appCache.invalidateTags(['events']);
  return res.json({ ok: true, success: true });
});

router.patch('/events/:id/status', async (req: AuthedRequest, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid event id' });
  }

  const supabase = createAdminClient();
  const isGlobalAdmin = req.profile?.role === 'admin';

  if (!isGlobalAdmin) {
    const { data: existing } = await supabase.from('events').select('college, club_id').eq('id', parsed.data).single();
    if (!existing || !canViewEvent(req.profile, existing)) {
      return res.status(403).json({ ok: false, error: 'You can only publish events for your own campus club.' });
    }
  }

  const statusSchema = z.enum(['draft', 'published', 'completed', 'cancelled']);
  const parsedStatus = statusSchema.safeParse(req.body.status);
  if (!parsedStatus.success) {
    return res.status(400).json({ ok: false, error: 'Invalid status' });
  }

  const { error } = await supabase
    .from('events')
    .update({ status: parsedStatus.data })
    .eq('id', parsed.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to update event status' });
  }

  appCache.invalidateTags(['events']);
  return res.json({ ok: true });
});

router.patch('/events/:id/meeting-link', async (req: AuthedRequest, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid event id' });
  }

  const supabase = createAdminClient();
  const isGlobalAdmin = req.profile?.role === 'admin';

  if (!isGlobalAdmin) {
    const { data: existing } = await supabase.from('events').select('college, club_id').eq('id', parsed.data).single();
    if (!existing || !canViewEvent(req.profile, existing)) {
      return res.status(403).json({ ok: false, error: 'You can only update events for your own campus club.' });
    }
  }

  const linkSchema = z.union([z.url('Invalid URL'), z.literal('')]);
  const parsedLink = linkSchema.safeParse(req.body.meeting_link);
  if (!parsedLink.success) {
    return res.status(400).json({ ok: false, error: parsedLink.error.issues[0].message });
  }

  const { error } = await supabase
    .from('events')
    .update({ meeting_link: parsedLink.data || null })
    .eq('id', parsed.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to save meeting link' });
  }

  appCache.invalidateTags(['events']);
  return res.json({ ok: true });
});

router.patch('/events/:id/archive', async (req: AuthedRequest, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid event id' });
  }

  const supabase = createAdminClient();
  const isGlobalAdmin = req.profile?.role === 'admin';

  if (!isGlobalAdmin) {
    const { data: existing } = await supabase.from('events').select('college, club_id').eq('id', parsed.data).single();
    if (!existing || !canViewEvent(req.profile, existing)) {
      return res.status(403).json({ ok: false, error: 'You can only archive events for your own campus club.' });
    }
  }

  const archiveSchema = z.object({
    recording_url: z.union([z.url(), z.literal(''), z.string().max(500)]).optional(),
    summary: z.string().max(5000).optional(),
  });
  const parsedData = archiveSchema.safeParse(req.body);
  if (!parsedData.success) {
    return res.status(400).json({ ok: false, error: 'Invalid archive data' });
  }

  const { error } = await supabase
    .from('events')
    .update(parsedData.data)
    .eq('id', parsed.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to save archive details' });
  }

  appCache.invalidateTags(['events']);
  return res.json({ ok: true });
});

router.delete('/events/:id', async (req: AuthedRequest, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid event id' });
  }

  const supabase = createAdminClient();
  const isGlobalAdmin = req.profile?.role === 'admin';

  if (!isGlobalAdmin) {
    const { data: existing } = await supabase.from('events').select('college, club_id').eq('id', parsed.data).single();
    if (!existing || !canViewEvent(req.profile, existing)) {
      return res.status(403).json({ ok: false, error: 'You can only delete events for your own campus club.' });
    }
  }

  const { error } = await supabase.from('events').delete().eq('id', parsed.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to delete event' });
  }

  appCache.invalidateTags(['events']);
  return res.json({ ok: true });
});

router.get('/events/:id/registrations', async (req: AuthedRequest, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid event id' });
  }

  const supabase = createAdminClient();
  const isGlobalAdmin = req.profile?.role === 'admin';

  const [eventResult, regsResult] = await Promise.all([
    supabase.from('events').select('title, club_id, college').eq('id', parsed.data).single(),
    supabase
      .from('registrations')
      .select('*, events(title, club_id, college)')
      .eq('event_id', parsed.data)
      .order('registered_at', { ascending: false }),
  ]);

  if (eventResult.error || regsResult.error) {
    return res.status(500).json({ ok: false, error: 'Failed to load registrations' });
  }

  if (!isGlobalAdmin && !canViewEvent(req.profile, eventResult.data)) {
    return res.status(403).json({
      ok: false,
      error: 'You can only view registrations for your own club.',
    });
  }

  return res.json({ ok: true, event: eventResult.data, registrations: regsResult.data });
});

// ---------- Community & Organizers Console ----------

router.get('/clubs/:idOrSlug/console', async (req: AuthedRequest, res: Response) => {
  try {
    const { idOrSlug } = req.params;
    const allClubs = await getAllClubs();
    const club = allClubs.find(c => c.id === idOrSlug || c.slug === idOrSlug.toLowerCase());

    if (!club) {
      return res.status(404).json({ ok: false, error: 'Club not found' });
    }

    if (!canViewClub(req.profile, club)) {
      return res.status(403).json({
        ok: false,
        error: req.profile?.role === 'organizer'
          ? 'You can only view your own club.'
          : 'Access denied to clubs outside your campus.',
      });
    }

    const supabase = createAdminClient();
    const clubCollege = (club.college || DEFAULT_COLLEGE).trim().toUpperCase();

    // Fetch in parallel:
    // 1. Organizers for this club
    // 2. Events for this club
    // 3. Students in this college
    const [orgProfilesRes, eventsRes, profilesRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, email, role, college, branch, year, created_at')
        .eq('role', 'organizer')
        .eq('club_id', club.id),
      supabase
        .from('events')
        .select('*')
        .eq('club_id', club.id)
        .order('date', { ascending: false }),
      supabase
        .from('profiles')
        .select('id, full_name, email, role, college, branch, year, created_at')
        .eq('role', 'student')
        .order('created_at', { ascending: false }),
    ]);

    const organizers = orgProfilesRes.data || [];
    const clubEvents = eventsRes.data || [];
    let students = profilesRes.data || [];

    // Filter students by this club's college
    students = students.filter(p => ((p as any).college || DEFAULT_COLLEGE).trim().toUpperCase() === clubCollege);

    // Fetch registrations for all events in this club
    const eventIds = clubEvents.map(e => e.id);
    let registrations: any[] = [];
    if (eventIds.length > 0) {
      const { data: regsData } = await supabase
        .from('registrations')
        .select('*')
        .in('event_id', eventIds)
        .order('registered_at', { ascending: false });

      const eventsMap = new Map(clubEvents.map(e => [e.id, e]));
      registrations = (regsData || []).map((r: any) => ({
        ...r,
        event: eventsMap.get(r.event_id) || null,
        events: eventsMap.get(r.event_id) || null,
      }));
    }

    // Categorize events by status
    const today = new Date().toISOString().split('T')[0];

    const upcomingEvents = clubEvents.filter(e => {
      return e.status === 'published' && e.date > today;
    });

    const inProgressEvents = clubEvents.filter(e => {
      return e.date === today && e.status === 'published';
    });

    const preCompletedEvents = clubEvents.filter(e => {
      return e.status === 'completed' || e.date < today;
    });

    // Compute organizer console analytics
    const totalRegistrations = registrations.length;
    const attendedCount = registrations.filter(r => r.attendance_status === 'attended').length;
    const attendanceRate = totalRegistrations > 0 ? Math.round((attendedCount / totalRegistrations) * 100) : 0;

    // Branch breakdown
    const branchMap = new Map<string, number>();
    registrations.forEach(r => {
      const b = r.branch ? r.branch.trim() : 'Other';
      branchMap.set(b, (branchMap.get(b) || 0) + 1);
    });
    const branchDistribution = Array.from(branchMap.entries())
      .map(([branch, count]) => ({ branch, count }))
      .sort((a, b) => b.count - a.count);

    // Year breakdown
    const yearMap = new Map<string, number>();
    registrations.forEach(r => {
      const y = r.year ? r.year.trim() : 'Unknown';
      yearMap.set(y, (yearMap.get(y) || 0) + 1);
    });
    const yearDistribution = Array.from(yearMap.entries())
      .map(([year, count]) => ({ year, count }))
      .sort((a, b) => b.count - a.count);

    return res.json({
      ok: true,
      club,
      organizers,
      students,
      events: {
        all: clubEvents,
        upcoming: upcomingEvents,
        inProgress: inProgressEvents,
        preCompleted: preCompletedEvents,
      },
      registrations,
      analytics: {
        totalRegistrations,
        attendedCount,
        attendanceRate,
        totalEvents: clubEvents.length,
        upcomingCount: upcomingEvents.length,
        inProgressCount: inProgressEvents.length,
        completedCount: preCompletedEvents.length,
        studentsCount: students.length,
        organizersCount: organizers.length,
        branchDistribution,
        yearDistribution,
      },
    });
  } catch (err: any) {
    console.error('Error in club console route:', err);
    return res.status(500).json({ ok: false, error: 'Failed to load community console data' });
  }
});

// ---------- Registrations ----------

router.get('/registrations', async (req: AuthedRequest, res: Response) => {
  const supabase = createAdminClient();
  const eventId = req.query.eventId as string | undefined;
  const clubId = req.query.clubId as string | undefined;
  const collegeParam = req.query.college as string | undefined;

  let query = supabase
    .from('registrations')
    .select('*, events(id, title, club_id, college, date, event_type, status)')
    .order('registered_at', { ascending: false });

  if (eventId) {
    query = query.eq('event_id', eventId);
  }

  const { data, error } = await query;

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to load registrations' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';

  let registrations = data || [];
  if (!isGlobalAdmin) {
    registrations = registrations.filter((r: any) => canViewEvent(req.profile, r.events || { college: r.college, club_id: null }));
  } else {
    // Admin optional filters
    if (clubId) {
      registrations = registrations.filter((r: any) => (r.events as any)?.club_id === clubId);
    }
    if (collegeParam) {
      const targetCollege = collegeParam.trim().toUpperCase();
      registrations = registrations.filter((r: any) => {
        const evCollege = ((r.events as any)?.college || r.college || DEFAULT_COLLEGE).trim().toUpperCase();
        return evCollege === targetCollege;
      });
    }
  }

  return res.json({ ok: true, registrations });
});

router.patch('/registrations/:id/attendance', async (req: AuthedRequest, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid registration id' });
  }

  const statusSchema = z.enum(['registered', 'attended', 'absent']);
  const parsedStatus = statusSchema.safeParse(req.body.attendance_status);
  if (!parsedStatus.success) {
    return res.status(400).json({ ok: false, error: 'Invalid attendance status' });
  }

  const supabase = createAdminClient();
  const isGlobalAdmin = req.profile?.role === 'admin';

  if (!isGlobalAdmin) {
    const { data: reg } = await supabase
      .from('registrations')
      .select('event_id, events(club_id, college)')
      .eq('id', parsed.data)
      .single();
    if (!reg || !canViewEvent(req.profile, (reg as any).events || {})) {
      return res.status(403).json({
        ok: false,
        error: 'You can only update attendance for your own club.',
      });
    }
  }

  const { error } = await supabase
    .from('registrations')
    .update({ attendance_status: parsedStatus.data })
    .eq('id', parsed.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to update attendance' });
  }
  return res.json({ ok: true });
});

router.delete('/registrations/:id', async (req: AuthedRequest, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid registration id' });
  }

  const supabase = createAdminClient();
  const isGlobalAdmin = req.profile?.role === 'admin';

  if (!isGlobalAdmin) {
    const { data: reg } = await supabase
      .from('registrations')
      .select('event_id, events(club_id, college)')
      .eq('id', parsed.data)
      .single();
    if (!reg || !canViewEvent(req.profile, (reg as any).events || {})) {
      return res.status(403).json({
        ok: false,
        error: 'You can only delete registrations for your own club.',
      });
    }
  }

  const { error } = await supabase.from('registrations').delete().eq('id', parsed.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to delete registration' });
  }
  return res.json({ ok: true });
});

// ---------- Campus people ----------

router.get('/campus-members', async (req: AuthedRequest, res: Response) => {
  const college = String(req.query.college || '').trim();
  if (!college) {
    return res.status(400).json({ ok: false, error: 'College is required' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const norm = college.toUpperCase();
  if (!isGlobalAdmin) {
    const ownCollege = (req.profile?.college || DEFAULT_COLLEGE).trim().toUpperCase();
    if (ownCollege !== norm) {
      return res.status(403).json({ ok: false, error: 'You can only view people from your own campus' });
    }
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, email, role, college, branch, year, created_at')
    .order('full_name', { ascending: true });

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to load campus members' });
  }

  const members = (data || [])
    .filter((person) => {
      if (!['student', 'organizer', 'admin'].includes(person.role)) return false;
      const campus = (person.college || DEFAULT_COLLEGE).trim().toUpperCase();
      return campus === norm;
    })
    .map((person) => ({
      id: person.id,
      full_name: person.full_name,
      email: person.email,
      role: person.role,
      branch: person.branch,
      year: person.year,
      created_at: person.created_at,
    }));

  res.set('Cache-Control', 'no-store');
  res.set('ETag', `W/"${Date.now()}"`);
  return res.json({ ok: true, college, members });
});

// ---------- Students ----------

router.get('/students', async (req: AuthedRequest, res: Response) => {
  const supabase = createAdminClient();
  const [profilesResult, registrationsResult] = await Promise.all([
    supabase.from('profiles').select('*').order('created_at', { ascending: false }),
    supabase
      .from('registrations')
      .select('full_name, email, event_id, attendance_status, registered_at, events(id, title, club_id)'),
  ]);

  if (profilesResult.error) {
    return res.status(500).json({ ok: false, error: 'Failed to load students' });
  }

  const allClubs = await getAllClubs();
  const clubsMap = new Map(allClubs.map(c => [c.id, c]));

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  let profiles = profilesResult.data || [];
  let registrations = registrationsResult.error ? [] : (registrationsResult.data || []);

  // In student directory ONLY students must be there (organizers are in Clubs & Communities)
  profiles = profiles.filter((p: any) => p.role === 'student');

  if (!isGlobalAdmin) {
    // Organizers can only see students from their own college
    profiles = profiles.filter((p: any) => {
      const studentCollege = (p.college || DEFAULT_COLLEGE).trim().toUpperCase();
      const orgCollege = userCollege.trim().toUpperCase();
      return studentCollege === orgCollege;
    });

    // Collect event registrations belonging to the organizer's college
    const collegeRegistrations = registrations.filter((r: any) => {
      const evCollege = ((r.events as any)?.college || DEFAULT_COLLEGE).trim().toUpperCase();
      return evCollege === userCollege.trim().toUpperCase();
    });

    registrations = collegeRegistrations;
  }

  // Enrich profiles with club info (only organizers belong to a club) and canEdit permissions
  const enrichedProfiles = profiles.map((p: any) => {
    const orgClubId = p.role === 'organizer' ? (p.club_id || null) : null;
    const isTargetAdmin = p.role === 'admin';
    const isTargetSelf = req.user?.id === p.id;
    let canEdit = false;
    if (isGlobalAdmin) {
      canEdit = !isTargetAdmin || isTargetSelf;
    } else if (req.profile?.role === 'organizer') {
      canEdit = p.role === 'student';
    }

    return {
      ...p,
      club_id: orgClubId,
      club: orgClubId ? (clubsMap.get(orgClubId) || null) : null,
      canEdit,
    };
  });

  return res.json({
    ok: true,
    profiles: enrichedProfiles,
    registrations,
    scopedClubId: !isGlobalAdmin ? (req.profile?.club_id || DEFAULT_CLUB_ID) : null,
    scopedCollege: !isGlobalAdmin ? userCollege : null,
  });
});

router.get('/students/:id', async (req: AuthedRequest, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid student id' });
  }

  const supabase = createAdminClient();
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', parsed.data)
    .single();

  if (profileError || !profile) {
    return res.status(404).json({ ok: false, error: 'Student not found' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';

  const studentEmail = profile.email;
  let studentRegistrations: any[] = [];
  if (studentEmail) {
    const { data: regs } = await supabase
      .from('registrations')
      .select('id, full_name, email, event_id, attendance_status, registered_at, events(id, title, club_id)')
      .eq('email', studentEmail)
      .order('registered_at', { ascending: false });
    if (regs) {
      studentRegistrations = regs;
    }
  }

  if (!isGlobalAdmin) {
    if (profile.role !== 'student') {
      return res.status(403).json({
        ok: false,
        error: 'Organizers can only view student profiles.',
      });
    }

    // Organizers can only view students from their own college
    const orgCollege = (req.profile?.college || DEFAULT_COLLEGE).trim().toUpperCase();
    const studentCollege = ((profile as any).college || DEFAULT_COLLEGE).trim().toUpperCase();
    if (orgCollege !== studentCollege) {
      return res.status(403).json({
        ok: false,
        error: 'You can only view students from your own college.',
      });
    }

    // Filter registrations so organizers only see registrations for their own college's events
    const orgCollege2 = (req.profile?.college || DEFAULT_COLLEGE).trim().toUpperCase();
    studentRegistrations = studentRegistrations.filter((r: any) => {
      const evCollege = ((r.events as any)?.college || DEFAULT_COLLEGE).trim().toUpperCase();
      return evCollege === orgCollege2;
    });
  }

  const allClubs = await getAllClubs();
  const clubsMap = new Map(allClubs.map(c => [c.id, c]));
  const orgClubId = profile.role === 'organizer' ? ((profile as any).club_id || null) : null;

  const isTargetAdmin = profile.role === 'admin';
  const isTargetSelf = req.user?.id === profile.id;
  let canEdit = false;
  if (isGlobalAdmin) {
    canEdit = !isTargetAdmin || isTargetSelf;
  } else if (req.profile?.role === 'organizer') {
    canEdit = profile.role === 'student';
  }

  return res.json({
    ok: true,
    profile: {
      ...profile,
      club_id: orgClubId,
      club: orgClubId ? (clubsMap.get(orgClubId) || null) : null,
      canEdit,
    },
    canEdit,
    registrations: studentRegistrations,
  });
});

router.put('/students/:id', async (req: AuthedRequest, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid student id' });
  }

  const supabase = createAdminClient();
  const isGlobalAdmin = req.profile?.role === 'admin';
  const isOrganizer = req.profile?.role === 'organizer';
  const requesterId = req.user?.id;
  const targetId = parsed.data;

  // Retrieve the target user's current profile from database
  const { data: targetProfile, error: targetError } = await supabase
    .from('profiles')
    .select('id, role, club_id, email, college')
    .eq('id', targetId)
    .single();

  if (targetError || !targetProfile) {
    return res.status(404).json({ ok: false, error: 'Student profile not found' });
  }

  // 1. Organizers can ONLY edit the profile of students from their own college
  if (isOrganizer) {
    if (targetProfile.role !== 'student') {
      return res.status(403).json({
        ok: false,
        error: 'Organizers can only edit the profile of students.',
      });
    }

    const orgCollege = (req.profile?.college || DEFAULT_COLLEGE).trim().toUpperCase();
    const studentCollege = ((targetProfile as any).college || DEFAULT_COLLEGE).trim().toUpperCase();
    if (orgCollege !== studentCollege) {
      return res.status(403).json({
        ok: false,
        error: 'Organizers can only edit students from their own college.',
      });
    }
  } else if (!isGlobalAdmin) {
    return res.status(403).json({ ok: false, error: 'Unauthorized' });
  }

  // 2. Admins can edit the profile of anyone (students, organizers) but NOT another admin
  if (isGlobalAdmin) {
    if (targetProfile.role === 'admin' && targetId !== requesterId) {
      return res.status(403).json({
        ok: false,
        error: 'Administrators cannot edit the profile of another administrator.',
      });
    }
  }

  const validation = studentProfileUpdateSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json({ ok: false, error: validation.error.issues[0].message });
  }

  // Non-admins cannot alter roles or clubs
  if (!isGlobalAdmin && (validation.data.role !== undefined || validation.data.club_id !== undefined)) {
    return res.status(403).json({
      ok: false,
      error: 'Only administrators can assign organizer or admin roles.',
    });
  }

  // Block admins from demoting themselves — would lock them out of the console.
  if (validation.data.role && req.user?.id === parsed.data) {
    const isDemotion = validation.data.role !== 'admin';
    if (isDemotion) {
      return res.status(400).json({
        ok: false,
        error: 'You cannot demote your own admin account. Ask another admin to do this.',
      });
    }
  }

  // Coerce empty strings on optional text fields to null so they clear in DB.
  const payload: Database['public']['Tables']['profiles']['Update'] = { ...validation.data };
  if (payload.college !== undefined && typeof payload.college === 'string' && payload.college.trim() === '') {
    payload.college = null;
  }
  if (payload.branch !== undefined && typeof payload.branch === 'string' && payload.branch.trim() === '') {
    payload.branch = null;
  }
  if (payload.year !== undefined && typeof payload.year === 'string' && payload.year.trim() === '') {
    payload.year = null;
  }

  const { error } = await supabase
    .from('profiles')
    .update(payload)
    .eq('id', parsed.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to update student profile' });
  }

  appCache.invalidateTags(['auth_sessions']);
  return res.json({ ok: true });
});

router.patch('/students/:id', async (req: AuthedRequest, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid student id' });
  }

  if (req.profile?.role !== 'admin') {
    return res.status(403).json({ ok: false, error: 'Only administrators can change user roles and clubs.' });
  }

  const patchSchema = z.object({
    role: z.enum(['student', 'admin', 'organizer']).optional(),
    club_id: z.string().uuid().nullable().optional(),
    college: z.string().min(1).optional(),
  });
  const parsedBody = patchSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({ ok: false, error: parsedBody.error.issues[0].message });
  }

  // Prevent admin from demoting self
  if (parsedBody.data.role && parsedBody.data.role !== 'admin' && req.user?.id === parsed.data) {
    return res.status(400).json({ ok: false, error: 'You cannot demote your own admin account.' });
  }

  const supabase = createAdminClient();
  const requesterId = req.user?.id;
  const targetId = parsed.data;

  // Retrieve target user profile to enforce admin protection
  const { data: targetProfile, error: targetError } = await supabase
    .from('profiles')
    .select('id, role')
    .eq('id', targetId)
    .single();

  if (targetError || !targetProfile) {
    return res.status(404).json({ ok: false, error: 'User profile not found' });
  }

  // Admins cannot modify another admin
  if (targetProfile.role === 'admin' && targetId !== requesterId) {
    return res.status(403).json({
      ok: false,
      error: 'Administrators cannot modify another administrator account.',
    });
  }

  const updateData: Database['public']['Tables']['profiles']['Update'] = {};

  if (parsedBody.data.role !== undefined) {
    updateData.role = parsedBody.data.role;
    // Students and Admins must never have a club_id
    if (parsedBody.data.role !== 'organizer') {
      updateData.club_id = null;
    }
  }

  if (parsedBody.data.college !== undefined) {
    updateData.college = parsedBody.data.college.trim();
    await ensureCollegeExists(updateData.college);
  }

  if (parsedBody.data.club_id !== undefined) {
    if (parsedBody.data.role === 'organizer') {
      updateData.club_id = parsedBody.data.club_id;
    } else if (parsedBody.data.role !== undefined) {
      updateData.club_id = null;
    } else {
      const { data: curr } = await supabase.from('profiles').select('role').eq('id', parsed.data).single();
      updateData.club_id = curr?.role === 'organizer' ? parsedBody.data.club_id : null;
    }
  }

  if (Object.keys(updateData).length === 0) {
    return res.status(400).json({ ok: false, error: 'No fields provided to update.' });
  }

  let { data: updated, error } = await supabase
    .from('profiles')
    .update(updateData)
    .eq('id', parsed.data)
    .select('*')
    .single();

  if (isColumnMissingErr(error)) {
    delete (updateData as any).club_id;
    const retry = await supabase
      .from('profiles')
      .update(updateData)
      .eq('id', parsed.data)
      .select('*')
      .single();
    updated = retry.data;
    error = retry.error;
  }

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to update user profile' });
  }

  const allClubs = await getAllClubs();
  const clubsMap = new Map(allClubs.map(c => [c.id, c]));
  const orgClubId = updated?.role === 'organizer' ? (updated.club_id || null) : null;

  appCache.invalidateTags(['auth_sessions']);
  return res.json({
    ok: true,
    profile: {
      ...updated,
      club_id: orgClubId,
      club: orgClubId ? (clubsMap.get(orgClubId) || null) : null,
    },
  });
});

router.delete('/students/:id', async (req: AuthedRequest, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid student id' });
  }

  if (req.profile?.role !== 'admin') {
    return res.status(403).json({ ok: false, error: 'Only administrators can delete student accounts.' });
  }

  // Prevent self-deletion to avoid admin lockout
  if (req.user?.id === parsed.data) {
    return res.status(400).json({ ok: false, error: 'You cannot delete your own admin account.' });
  }

  const supabase = createAdminClient();

  // Retrieve student's email and role to clean up event registrations and enforce permissions
  const { data: studentProfile } = await supabase
    .from('profiles')
    .select('email, role')
    .eq('id', parsed.data)
    .maybeSingle();

  // Admins cannot delete another admin
  if (studentProfile?.role === 'admin') {
    return res.status(403).json({
      ok: false,
      error: 'Administrators cannot delete another administrator account.',
    });
  }

  if (studentProfile?.email) {
    try {
      await supabase.from('registrations').delete().eq('email', studentProfile.email);
    } catch (regErr) {
      console.warn('[Admin] Note cleaning up registrations on student deletion:', regErr);
    }
  }

  // Delete from public.profiles
  const { error } = await supabase.from('profiles').delete().eq('id', parsed.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to delete student' });
  }

  // Also permanently delete user credentials from Supabase Auth (auth.users)
  try {
    await supabase.auth.admin.deleteUser(parsed.data);
  } catch (authErr) {
    console.warn('[Admin] Note deleting user from Supabase Auth:', authErr);
  }

  appCache.invalidateTags(['auth_sessions']);
  return res.json({ ok: true, success: true, message: 'Account permanently deleted from system.' });
});

// ---------- Announcements ----------

router.get('/announcements', async (_req: Request, res: Response) => {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('announcements')
    .select('*, events(title)')
    .order('created_at', { ascending: false });

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to load announcements' });
  }
  return res.json({ ok: true, announcements: data });
});

router.get('/announcements/:id', async (req: Request, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid announcement id' });
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('announcements')
    .select('*')
    .eq('id', parsed.data)
    .single();

  if (error || !data) {
    return res.status(404).json({ ok: false, error: 'Announcement not found' });
  }
  return res.json({ ok: true, announcement: data });
});

router.post('/announcements', async (req: AuthedRequest, res: Response) => {
  const validation = announcementSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json({ ok: false, error: validation.error.issues[0].message });
  }

  const { publish_date: _publish_date, ...data } = validation.data;
  const supabase = createAdminClient();
  const { error } = await supabase.from('announcements').insert({
    ...data,
    title: sanitizeText(data.title),
    message: sanitizeText(data.message),
    created_by: req.user?.id,
  });

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to create announcement' });
  }

  appCache.invalidateTags(['announcements']);
  return res.json({ ok: true, success: true });
});

router.put('/announcements/:id', async (req: Request, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid announcement id' });
  }

  const validation = announcementSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json({ ok: false, error: validation.error.issues[0].message });
  }

  const { publish_date: _publish_date, ...data } = validation.data;
  const supabase = createAdminClient();
  const { error } = await supabase
    .from('announcements')
    .update({
      ...data,
      title: sanitizeText(data.title),
      message: sanitizeText(data.message),
    })
    .eq('id', parsed.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to update announcement' });
  }

  appCache.invalidateTags(['announcements']);
  return res.json({ ok: true });
});

router.patch('/announcements/:id/toggle', async (req: Request, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid announcement id' });
  }

  const supabase = createAdminClient();
  const { data: current } = await supabase
    .from('announcements')
    .select('is_active')
    .eq('id', parsed.data)
    .single();

  const { error } = await supabase
    .from('announcements')
    .update({ is_active: !current?.is_active })
    .eq('id', parsed.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to toggle announcement' });
  }

  appCache.invalidateTags(['announcements']);
  return res.json({ ok: true });
});

router.delete('/announcements/:id', async (req: Request, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid announcement id' });
  }

  const supabase = createAdminClient();
  const { error } = await supabase.from('announcements').delete().eq('id', parsed.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to delete announcement' });
  }

  appCache.invalidateTags(['announcements']);
  return res.json({ ok: true });
});

// ---------- Community links ----------

router.get('/community-links', async (_req: Request, res: Response) => {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('community_links')
    .select('*')
    .order('platform', { ascending: true });

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to load community links' });
  }
  return res.json({ ok: true, links: data });
});

router.get('/community-links/:id', async (req: Request, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid link id' });
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('community_links')
    .select('*')
    .eq('id', parsed.data)
    .single();

  if (error || !data) {
    return res.status(404).json({ ok: false, error: 'Community link not found' });
  }
  return res.json({ ok: true, link: data });
});

router.post('/community-links', async (req: Request, res: Response) => {
  const validation = communityLinkSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json({ ok: false, error: validation.error.issues[0].message });
  }

  const data = validation.data;
  const supabase = createAdminClient();
  const { error } = await supabase.from('community_links').insert({
    ...data,
    platform: sanitizeText(data.platform),
    url: data.url.toLowerCase().trim(),
  });

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to create community link' });
  }

  appCache.invalidateTags(['community_links']);
  return res.json({ ok: true, success: true });
});

router.put('/community-links/:id', async (req: Request, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid link id' });
  }

  const validation = communityLinkSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json({ ok: false, error: validation.error.issues[0].message });
  }

  const data = validation.data;
  const supabase = createAdminClient();
  const { error } = await supabase
    .from('community_links')
    .update({
      ...data,
      platform: sanitizeText(data.platform),
      url: data.url.toLowerCase().trim(),
    })
    .eq('id', parsed.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to update community link' });
  }

  appCache.invalidateTags(['community_links']);
  return res.json({ ok: true });
});

router.patch('/community-links/:id/toggle', async (req: Request, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid link id' });
  }

  const supabase = createAdminClient();
  const { data: current } = await supabase
    .from('community_links')
    .select('is_active')
    .eq('id', parsed.data)
    .single();

  const { error } = await supabase
    .from('community_links')
    .update({ is_active: !current?.is_active })
    .eq('id', parsed.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to toggle community link' });
  }

  appCache.invalidateTags(['community_links']);
  return res.json({ ok: true });
});

router.delete('/community-links/:id', async (req: Request, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid link id' });
  }

  const supabase = createAdminClient();
  const { error } = await supabase.from('community_links').delete().eq('id', parsed.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to delete community link' });
  }

  appCache.invalidateTags(['community_links']);
  return res.json({ ok: true });
});

// ---------- Resources ----------

router.get('/resources', async (req: AuthedRequest, res: Response) => {
  const supabase = createAdminClient();
  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const { data, error } = await supabase
    .from('resources')
    .select('*, events(title)')
    .order('created_at', { ascending: false });

  if (error) {
    if (error.code === 'PGRST205' || error.message?.includes('Could not find the table')) {
      console.warn('[Admin] public.resources table not yet created in Supabase.');
      return res.json({ ok: true, resources: [] });
    }
    return res.status(500).json({ ok: false, error: 'Failed to load resources' });
  }

  let resources = (data || []).map((r: any) => ({ ...r, college: r.college || DEFAULT_COLLEGE }));
  if (!isGlobalAdmin) {
    resources = resources.filter((r: any) => (r.college || DEFAULT_COLLEGE).trim().toUpperCase() === userCollege.trim().toUpperCase());
  }

  return res.json({ ok: true, resources });
});

router.get('/resources/:id', async (req: AuthedRequest, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid resource id' });
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('resources')
    .select('*')
    .eq('id', parsed.data)
    .single();

  if (error || !data) {
    return res.status(404).json({ ok: false, error: 'Resource not found' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;
  const resCollege = (data as any).college || DEFAULT_COLLEGE;

  if (!isGlobalAdmin && resCollege.trim().toUpperCase() !== userCollege.trim().toUpperCase()) {
    return res.status(403).json({ ok: false, error: 'You only have permission to view resources from your college.' });
  }

  return res.json({ ok: true, resource: data });
});

router.post('/resources', async (req: AuthedRequest, res: Response) => {
  const validation = resourceSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json({ ok: false, error: validation.error.issues[0].message });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;
  const collegeToAssign = isGlobalAdmin ? (validation.data.college || userCollege) : userCollege;

  await ensureCollegeExists(collegeToAssign);

  const data = {
    ...validation.data,
    college: collegeToAssign,
  };
  const supabase = createAdminClient();
  const { data: resource, error } = await supabase.from('resources').insert({
    ...data,
    title: sanitizeText(data.title),
    description: data.description ? sanitizeText(data.description) : null,
    link: data.link.toLowerCase().trim(),
  }).select().single();

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to create resource' });
  }

  if (resource) {
    await upsertAzure('resources', resource);
  }
  appCache.invalidateTags(['resources']);
  return res.json({ ok: true, success: true, resource });
});

router.put('/resources/:id', async (req: AuthedRequest, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid resource id' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const supabase = createAdminClient();
  const { data: existing, error: fetchErr } = await supabase
    .from('resources')
    .select('college')
    .eq('id', parsed.data)
    .single();

  if (fetchErr || !existing) {
    return res.status(404).json({ ok: false, error: 'Resource not found' });
  }

  const resCollege = existing.college || DEFAULT_COLLEGE;
  if (!isGlobalAdmin && resCollege.trim().toUpperCase() !== userCollege.trim().toUpperCase()) {
    return res.status(403).json({ ok: false, error: 'You only have permission to edit resources from your college.' });
  }

  const validation = resourceSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json({ ok: false, error: validation.error.issues[0].message });
  }

  const collegeToAssign = isGlobalAdmin ? (validation.data.college || resCollege) : userCollege;
  await ensureCollegeExists(collegeToAssign);

  const data = {
    ...validation.data,
    college: collegeToAssign,
  };

  const { data: resource, error } = await supabase
    .from('resources')
    .update({
      ...data,
      title: sanitizeText(data.title),
      description: data.description ? sanitizeText(data.description) : null,
      link: data.link.toLowerCase().trim(),
    })
    .eq('id', parsed.data)
    .select()
    .single();

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to update resource' });
  }

  if (resource) {
    await upsertAzure('resources', resource);
  }
  appCache.invalidateTags(['resources']);
  return res.json({ ok: true });
});

router.patch('/resources/:id/toggle', async (req: AuthedRequest, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid resource id' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const supabase = createAdminClient();
  const { data: current } = await supabase
    .from('resources')
    .select('is_active, college')
    .eq('id', parsed.data)
    .single();

  if (!current) {
    return res.status(404).json({ ok: false, error: 'Resource not found' });
  }

  const resCollege = current.college || DEFAULT_COLLEGE;
  if (!isGlobalAdmin && resCollege.trim().toUpperCase() !== userCollege.trim().toUpperCase()) {
    return res.status(403).json({ ok: false, error: 'You only have permission to modify resources from your college.' });
  }

  const { error } = await supabase
    .from('resources')
    .update({ is_active: !current?.is_active })
    .eq('id', parsed.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to toggle resource' });
  }

  await upsertAzure('resources', { id: parsed.data, is_active: !current?.is_active });
  appCache.invalidateTags(['resources']);
  return res.json({ ok: true });
});

router.delete('/resources/:id', async (req: AuthedRequest, res: Response) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid resource id' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const supabase = createAdminClient();
  const { data: existing } = await supabase
    .from('resources')
    .select('college')
    .eq('id', parsed.data)
    .single();

  if (!existing) {
    return res.status(404).json({ ok: false, error: 'Resource not found' });
  }

  const resCollege = existing.college || DEFAULT_COLLEGE;
  if (!isGlobalAdmin && resCollege.trim().toUpperCase() !== userCollege.trim().toUpperCase()) {
    return res.status(403).json({ ok: false, error: 'You only have permission to delete resources from your college.' });
  }

  const { error } = await supabase.from('resources').delete().eq('id', parsed.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to delete resource' });
  }

  await deleteAzure('resources', parsed.data);
  appCache.invalidateTags(['resources']);
  return res.json({ ok: true });
});

router.post('/resources/seed', async (_req: Request, res: Response) => {
  const supabase = createAdminClient();

  const seedResources = [
    {
      title: 'MDN Web Docs',
      description: 'The best place to learn web development. Detailed documentation on HTML, CSS, JavaScript, and Web APIs.',
      link: 'https://developer.mozilla.org/',
      category: 'free-tools',
      is_active: true,
    },
    {
      title: 'DevDocs API Documentation',
      description: 'Combines multiple API documentations in a fast, organized, and searchable offline-ready interface.',
      link: 'https://devdocs.io/',
      category: 'free-tools',
      is_active: true,
    },
    {
      title: 'Regex101 Regular Expression Tester',
      description: 'Online regex tester and debugger with syntax highlighting, visual breakdown, and explanation.',
      link: 'https://regex101.com/',
      category: 'free-tools',
      is_active: true,
    },
    {
      title: 'NeetCode 150 Algorithmic Roadmap',
      description: 'The definitive coding interview preparation roadmap with video solutions in Python, C++, and Java.',
      link: 'https://neetcode.io/',
      category: 'dsa',
      is_active: true,
    },
    {
      title: 'Striver SDE Sheet by takeUforward',
      description: 'Top 180+ Data Structures & Algorithms problems frequently asked in Product-Based Companies and FAANG.',
      link: 'https://takeuforward.org/interviews/strivers-sde-sheet-top-coding-interview-problems/',
      category: 'dsa',
      is_active: true,
    },
    {
      title: 'Love Babbar DSA Sheet',
      description: 'Comprehensive DSA sheet covering 550+ interview questions with explanations, widely followed by placement aspirants.',
      link: 'https://www.lbdsheet.com/',
      category: 'dsa',
      is_active: true,
    },
    {
      title: 'GFG DSA Roadmap',
      description: 'GeeksforGeeks structured roadmap for learning Data Structures and Algorithms from basic to advanced level.',
      link: 'https://www.geeksforgeeks.org/data-structures/',
      category: 'dsa',
      is_active: true,
    },
    {
      title: 'CodeSignal DSA',
      description: 'Practice DSA problems with interactive coding environment and skill assessment tests.',
      link: 'https://codesignal.com/',
      category: 'dsa',
      is_active: true,
    },
    {
      title: 'Roadmap.sh Interactive Developer Roadmaps',
      description: 'Community-driven interactive roadmaps, best practices, and career guides for frontend, backend, devops, and AI.',
      link: 'https://roadmap.sh/',
      category: 'roadmaps',
      is_active: true,
    },
    {
      title: 'Harvard CS50x Introduction to Computer Science',
      description: 'Harvard University\'s world-renowned introduction to the intellectual enterprises of computer science and art of programming.',
      link: 'https://cs50.harvard.edu/x/',
      category: 'courses',
      is_active: true,
    },
    {
      title: 'ByteByteGo System Design Primer',
      description: 'Visual system design explanations, high scalability architectural case studies, and interview guides.',
      link: 'https://bytebytego.com/',
      category: 'system-design',
      is_active: true,
    },
    {
      title: 'Tech Interview Handbook by Yangshun Tay',
      description: 'Curated coding interview preparation materials, behavioral questions, resume guides, and negotiation tactics.',
      link: 'https://www.techinterviewhandbook.org/',
      category: 'interview-prep',
      is_active: true,
    },
    {
      title: 'First Contributions Guide to Open Source',
      description: 'Hands-on beginner-friendly tutorial for making your first pull request on GitHub and contributing to open source.',
      link: 'https://firstcontributions.github.io/',
      category: 'open-source',
      is_active: true,
    },
    {
      title: 'Devpost Global Hackathon Hub',
      description: 'Global hackathons directory sponsored by Google, Microsoft, AWS, OpenAI, and Solana with cash prize pools.',
      link: 'https://devpost.com/hackathons',
      category: 'hackathons',
      is_active: true,
    },
    {
      title: 'freeCodeCamp Verified Certifications',
      description: 'Earn free verified certifications in Web Design, JavaScript Algorithms, Front End Libraries, and Backend APIs.',
      link: 'https://www.freecodecamp.org/',
      category: 'certifications',
      is_active: true,
    },
  ];

  const { data, error } = await supabase.from('resources').insert(seedResources).select();

  if (error) {
    console.error('Error seeding resources:', error);
    return res.status(500).json({ ok: false, error: 'Failed to seed resources' });
  }

  await upsertManyAzure('resources', data || []);
  appCache.invalidateTags(['resources']);
  return res.json({ ok: true, message: `Successfully seeded ${seedResources.length} curated resources!` });
});

// ---------- Showcase Projects Admin Management ----------

const showcaseUpdateSchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  featured: z.boolean().optional(),
  title: z.string().min(2).max(100).optional(),
  tagline: z.string().min(5).max(200).optional(),
  category: z.string().optional(),
  stars: z.number().int().min(0).optional(),
});

router.get('/showcase', async (req: AuthedRequest, res: Response) => {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('showcase_projects')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.warn('[Admin] Failed to load showcase projects:', error.message);
    return res.json({ ok: true, projects: [] });
  }

  const projects = (data || []).filter((project) => canViewProject(req.profile, project));
  return res.json({ ok: true, projects });
});

router.patch('/showcase/:id', async (req: Request, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid project id' });
  }

  const parsedBody = showcaseUpdateSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({ ok: false, error: parsedBody.error.issues[0].message });
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('showcase_projects')
    .update({
      ...parsedBody.data,
      updated_at: new Date().toISOString(),
    })
    .eq('id', parsedId.data)
    .select()
    .single();

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to update showcase project' });
  }

  if (data) {
    await upsertAzure('showcase_projects', data);
  }
  appCache.invalidateTags(['showcase']);
  return res.json({ ok: true });
});

router.delete('/showcase/:id', async (req: Request, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid project id' });
  }

  const supabase = createAdminClient();
  const { error } = await supabase
    .from('showcase_projects')
    .delete()
    .eq('id', parsedId.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to delete showcase project' });
  }

  await deleteAzure('showcase_projects', parsedId.data);
  appCache.invalidateTags(['showcase']);
  return res.json({ ok: true });
});

// ---------- Competitions Admin Management ----------

router.get('/competitions', async (req: AuthedRequest, res: Response) => {
  const supabase = createAdminClient();
  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const { data, error } = await supabase
    .from('competitions')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    if (error.code === 'PGRST205' || error.message?.includes('Could not find the table')) {
      console.warn('[Admin] public.competitions table not yet created in Supabase.');
      return res.json({ ok: true, competitions: [] });
    }
    console.error('Error fetching admin competitions:', error);
    return res.status(500).json({ ok: false, error: 'Failed to load competitions' });
  }

  let comps = (data || []).map((c: any) => ({ ...c, college: c.college || DEFAULT_COLLEGE }));
  const filterCollege = (req.query.college as string | undefined)?.trim();

  if (filterCollege && filterCollege.toLowerCase() !== 'all') {
    comps = comps.filter((c: any) => {
      const col = (c.college || DEFAULT_COLLEGE).trim().toUpperCase();
      if (col === 'ALL' || col === 'ALL CAMPUSES') return true;
      const list = col.split(',').map((x: string) => x.trim().toUpperCase());
      return list.includes(filterCollege.toUpperCase());
    });
  } else if (!isGlobalAdmin) {
    comps = comps.filter((c: any) => {
      const col = (c.college || DEFAULT_COLLEGE).trim().toUpperCase();
      if (col === 'ALL' || col === 'ALL CAMPUSES') return true;
      const list = col.split(',').map((x: string) => x.trim().toUpperCase());
      return list.includes(userCollege.trim().toUpperCase());
    });
  }

  return res.json({ ok: true, competitions: comps });
});

router.get('/competitions/:id', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid competition id' });
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('competitions')
    .select('*')
    .eq('id', parsedId.data)
    .single();

  if (error || !data) {
    return res.status(404).json({ ok: false, error: 'Competition not found' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;
  const compCollege = (data as any).college || DEFAULT_COLLEGE;

  if (!isGlobalAdmin && compCollege.trim().toUpperCase() !== userCollege.trim().toUpperCase()) {
    return res.status(403).json({ ok: false, error: 'You only have permission to view competitions from your college.' });
  }

  return res.json({ ok: true, competition: data });
});

router.post('/competitions', async (req: AuthedRequest, res: Response) => {
  const parsed = competitionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: parsed.error.issues[0].message });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;
  const collegeToAssign = isGlobalAdmin ? (parsed.data.college || userCollege) : userCollege;

  await ensureCollegeExists(collegeToAssign);

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('competitions')
    .insert([{
      ...parsed.data,
      college: collegeToAssign,
    }])
    .select()
    .single();

  if (error) {
    console.error('Error creating competition:', error);
    return res.status(500).json({ ok: false, error: 'Failed to create competition' });
  }

  if (data) {
    await upsertAzure('competitions', data);
  }
  appCache.invalidateTags(['competitions']);
  return res.status(201).json({ ok: true, competition: data });
});

router.put('/competitions/:id', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid competition id' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const supabase = createAdminClient();
  const { data: existing, error: fetchErr } = await supabase
    .from('competitions')
    .select('college')
    .eq('id', parsedId.data)
    .single();

  if (fetchErr || !existing) {
    return res.status(404).json({ ok: false, error: 'Competition not found' });
  }

  const compCollege = existing.college || DEFAULT_COLLEGE;
  if (!isGlobalAdmin && compCollege.trim().toUpperCase() !== userCollege.trim().toUpperCase()) {
    return res.status(403).json({ ok: false, error: 'You only have permission to edit competitions from your college.' });
  }

  const parsed = competitionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: parsed.error.issues[0].message });
  }

  const collegeToAssign = isGlobalAdmin ? (parsed.data.college || compCollege) : userCollege;
  await ensureCollegeExists(collegeToAssign);

  const { data, error } = await supabase
    .from('competitions')
    .update({
      ...parsed.data,
      college: collegeToAssign,
    })
    .eq('id', parsedId.data)
    .select()
    .single();

  if (error) {
    console.error('Error updating competition:', error);
    return res.status(500).json({ ok: false, error: 'Failed to update competition' });
  }

  if (data) {
    await upsertAzure('competitions', data);
  }
  appCache.invalidateTags(['competitions']);
  return res.json({ ok: true, competition: data });
});

router.patch('/competitions/:id/toggle', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid competition id' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const supabase = createAdminClient();
  const { data: current, error: getErr } = await supabase
    .from('competitions')
    .select('is_active, college')
    .eq('id', parsedId.data)
    .single();

  if (getErr || !current) {
    return res.status(404).json({ ok: false, error: 'Competition not found' });
  }

  const compCollege = current.college || DEFAULT_COLLEGE;
  if (!isGlobalAdmin && compCollege.trim().toUpperCase() !== userCollege.trim().toUpperCase()) {
    return res.status(403).json({ ok: false, error: 'You only have permission to modify competitions from your college.' });
  }

  const { error: updateErr } = await supabase
    .from('competitions')
    .update({ is_active: !current.is_active })
    .eq('id', parsedId.data);

  if (updateErr) {
    return res.status(500).json({ ok: false, error: 'Failed to toggle competition status' });
  }

  await upsertAzure('competitions', { id: parsedId.data, is_active: !current.is_active });
  appCache.invalidateTags(['competitions']);
  return res.json({ ok: true, is_active: !current.is_active });
});

router.delete('/competitions/:id', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid competition id' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const supabase = createAdminClient();
  const { data: existing } = await supabase
    .from('competitions')
    .select('college')
    .eq('id', parsedId.data)
    .single();

  if (!existing) {
    return res.status(404).json({ ok: false, error: 'Competition not found' });
  }

  const compCollege = existing.college || DEFAULT_COLLEGE;
  if (!isGlobalAdmin && compCollege.trim().toUpperCase() !== userCollege.trim().toUpperCase()) {
    return res.status(403).json({ ok: false, error: 'You only have permission to delete competitions from your college.' });
  }

  const { error } = await supabase
    .from('competitions')
    .delete()
    .eq('id', parsedId.data);

  if (error) {
    console.error('Error deleting competition:', error);
    return res.status(500).json({ ok: false, error: 'Failed to delete competition' });
  }

  await deleteAzure('competitions', parsedId.data);
  appCache.invalidateTags(['competitions']);
  return res.json({ ok: true });
});

router.post('/competitions/seed', async (_req: Request, res: Response) => {
  const supabase = createAdminClient();

  const seedCompetitions = [
    {
      title: 'Smart India Hackathon (SIH 2026)',
      subtitle: "World's Largest Open Innovation Model for Higher Education Students",
      platform: 'Ministry of Education / AICTE',
      platform_url: 'https://sih.gov.in/',
      type: 'hackathon',
      difficulty: 'All Levels',
      prize_pool: '₹1,00,000 per Problem Statement',
      team_size: '6 Members (Min 1 Female Member Mandatory)',
      mode: 'Hybrid',
      status: 'Live Now',
      start_date: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      deadline_date: 'Oct 15, 2026',
      target_date: new Date(Date.now() + 45 * 24 * 60 * 60 * 1000).toISOString(),
      description: 'Nationwide initiative providing students a platform to solve pressing problems of ministries, departments, industries, and other organizations.',
      tags: ['hackathon', 'hardware', 'software', 'gov-india', 'ai-iot'],
      banner_gradient: 'from-amber-500/20 via-orange-500/20 to-red-500/20',
      perks: ['Cash prizes from Government Ministries', 'Direct Pre-Placement Interview (PPI) offers', 'National recognition & AICTE felicitation certificate', 'Incubation & venture capital mentorship support'],
      eligibility: 'Regular undergraduate / postgraduate students from AICTE/UGC approved engineering & tech institutions.',
      timeline: [
        { date: 'Aug 2026', title: 'Problem Statements Release', desc: 'Hardware & Software problem statement pool unlocked by ministries.' },
        { date: 'Oct 2026', title: 'Internal Campus Hackathons', desc: 'College SPOC selects and nominates top teams.' },
        { date: 'Dec 2026', title: 'Grand Finale (36h Hackathon)', desc: '36-hour non-stop nationwide offline coding & hardware demo rounds.' }
      ],
      prep_kit: [
        { title: 'Official PPT Idea Template', url: 'https://sih.gov.in/', type: 'template' },
        { title: 'Previous Winning Prototypes Archive', url: 'https://github.com/topics/sih-winner', type: 'guide' }
      ],
      checklist: ['Form a 6-member cross-functional team', 'Select problem statement matching your tech stack', 'Prepare PPT following mandatory 6-slide SIH layout', 'Submit internal nomination through CampusCoder SPOC'],
      featured: true,
      is_active: true
    },
    {
      title: 'LeetCode Weekly & Biweekly Contests',
      subtitle: 'Global algorithmic speed & problem-solving rank ladder',
      platform: 'LeetCode',
      platform_url: 'https://leetcode.com/contest/',
      type: 'competitive-programming',
      difficulty: 'Intermediate',
      prize_pool: 'LeetCoins, Badges & FAANG Recruiter Visibility',
      team_size: 'Individual (Solo)',
      mode: 'Online',
      status: 'Weekly Recurring',
      start_date: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
      deadline_date: 'Every Sunday (8:00 AM IST)',
      target_date: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString(),
      description: 'Weekly 90-minute contests with 4 algorithmic problems ranging from easy string parsing to hard dynamic programming on trees and graphs.',
      tags: ['algorithms', 'data-structures', 'weekly', 'rating'],
      banner_gradient: 'from-amber-500/20 via-yellow-500/20 to-emerald-500/20',
      perks: ['Global Elo-based rating graph', 'Redeemable LeetCode official merchandise & hoodies', 'Automated interview referrals for Knight & Guardian rank holders', 'Detailed post-contest editorial discussions'],
      eligibility: 'Open to anyone worldwide with a free LeetCode account.',
      timeline: [
        { date: 'Every Saturday', title: 'Biweekly Contest (8:00 PM IST)', desc: '90-minute timed 4-problem algorithmic set.' },
        { date: 'Every Sunday', title: 'Weekly Contest (8:00 AM IST)', desc: 'Flagship rating contest with global leaderboard recalculation.' }
      ],
      prep_kit: [
        { title: 'NeetCode 150 Contest Patterns', url: 'https://neetcode.io/', type: 'guide' },
        { title: 'USACO Guide Advanced Algorithms', url: 'https://usaco.guide/', type: 'practice' }
      ],
      checklist: ['Practice template snippets in fast I/O', 'Master standard BFS/DFS and two-pointer templates', 'Analyze optimal space-time constraints before coding'],
      featured: true,
      is_active: true
    },
    {
      title: 'Smart India Hackathon 2025 Grand Finale (Concluded)',
      subtitle: 'Official 36-Hour National Championship Archive',
      platform: 'AICTE / MoE Innovation Cell',
      platform_url: 'https://sih.gov.in/',
      type: 'hackathon',
      difficulty: 'All Levels',
      prize_pool: '₹1,00,000 per Problem Statement',
      team_size: '6 Members',
      mode: 'Offline at Nodal Centers',
      status: 'Concluded',
      start_date: '2025-12-10T09:00:00.000Z',
      deadline_date: 'Dec 12, 2025',
      target_date: '2025-12-12T18:00:00.000Z',
      concluded_date: 'Dec 12, 2025',
      description: 'Concluded edition of SIH 2025 where over 1,200 collegiate teams competed live across 50 nodal centers in India.',
      tags: ['hackathon', 'archive', 'winners', 'hardware', 'software'],
      banner_gradient: 'from-slate-700/20 via-slate-800/20 to-slate-900/20',
      perks: ['120 winning teams felicitated', 'National media coverage and seed funding grants', 'Full access to winning open-source repositories'],
      eligibility: 'Completed season archive.',
      timeline: [
        { date: 'Dec 11, 2025', title: '36-Hour Non-stop Hackathon', desc: 'Live mentoring and 3 evaluation jury rounds.' },
        { date: 'Dec 12, 2025', title: 'Results Declaration & Award Ceremony', desc: 'Winners announced with ₹1 Lakh award per problem statement.' }
      ],
      prep_kit: [
        { title: 'SIH 2025 Winning Projects Compendium', url: 'https://github.com/topics/sih-winner', type: 'guide' }
      ],
      checklist: ['Review winning architectural presentations', 'Study top scoring documentation formats'],
      featured: false,
      is_active: true
    }
  ];

  const { data, error } = await supabase.from('competitions').insert(seedCompetitions).select();

  if (error) {
    console.error('Error seeding competitions:', error);
    return res.status(500).json({ ok: false, error: 'Failed to seed competitions' });
  }

  await upsertManyAzure('competitions', data || []);
  appCache.invalidateTags(['competitions']);
  return res.json({ ok: true, message: `Successfully seeded ${seedCompetitions.length} competitions!` });
});

// ---------- Notes PDF & Academic Handbooks Admin Management ----------

router.get('/notes/folders', async (req: AuthedRequest, res: Response) => {
  const { subject_code, code } = req.query;
  const targetCode = (subject_code || code) as string | undefined;
  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const supabase = createAdminClient();
  let query = supabase.from('note_folders').select('*').order('created_at', { ascending: true });

  if (targetCode && targetCode.trim()) {
    query = query.eq('subject_code', targetCode.trim());
  }

  const { data, error } = await query;
  if (error) {
    if (error.code === 'PGRST205' || error.code === 'PGRST204' || error.message?.includes('Could not find the table') || error.message?.includes('schema cache')) {
      return res.json({ ok: true, folders: [] });
    }
    console.error('Error fetching admin note folders:', error);
    return res.status(500).json({ ok: false, error: 'Failed to load note folders' });
  }

  let folderList = (data || []).map((f: any) => ({ ...f, college: f.college || DEFAULT_COLLEGE }));
  if (!isGlobalAdmin) {
    folderList = folderList.filter((f: any) => (f.college || DEFAULT_COLLEGE).trim().toUpperCase() === userCollege.trim().toUpperCase());
  }

  if (folderList.length > 0) {
    const folderIds = folderList.map(f => f.id);
    const { data: docCounts } = await supabase
      .from('notes')
      .select('folder_id')
      .in('folder_id', folderIds);

    const countMap: Record<string, number> = {};
    (docCounts || []).forEach((d: { folder_id: string | null }) => {
      if (d.folder_id) {
        countMap[d.folder_id] = (countMap[d.folder_id] || 0) + 1;
      }
    });

    const enriched = folderList.map(f => ({
      ...f,
      document_count: countMap[f.id] || 0,
    }));

    return res.json({ ok: true, folders: enriched });
  }

  return res.json({ ok: true, folders: folderList });
});

router.post('/notes/folders', async (req: AuthedRequest, res: Response) => {
  const parsed = noteFolderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: parsed.error.issues[0].message });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;
  const collegeToAssign = isGlobalAdmin ? (parsed.data.college || userCollege) : userCollege;

  await ensureCollegeExists(collegeToAssign);

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('note_folders')
    .insert([{
      ...parsed.data,
      college: collegeToAssign,
    }])
    .select()
    .single();

  if (error) {
    console.error('Error creating note folder:', error);
    if (error.code === 'PGRST205' || error.code === 'PGRST204' || error.message?.includes('note_folders') || error.message?.includes('Could not find the table') || error.message?.includes('schema cache')) {
      return res.status(400).json({
        ok: false,
        error: "Table 'note_folders' not found in database. Please run the SQL migration in your Supabase Dashboard SQL Editor."
      });
    }
    return res.status(500).json({ ok: false, error: 'Failed to create note folder: ' + error.message });
  }

  if (data) {
    await upsertAzure('note_folders', data);
  }
  appCache.invalidateTags(['notes', 'note_folders']);
  return res.status(201).json({ ok: true, folder: data });
});

router.put('/notes/folders/:id', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid folder id' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const supabase = createAdminClient();
  const { data: existing, error: fetchErr } = await supabase
    .from('note_folders')
    .select('college')
    .eq('id', parsedId.data)
    .single();

  if (fetchErr || !existing) {
    return res.status(404).json({ ok: false, error: 'Folder not found' });
  }

  const folderCollege = existing.college || DEFAULT_COLLEGE;
  if (!isGlobalAdmin && folderCollege.trim().toUpperCase() !== userCollege.trim().toUpperCase()) {
    return res.status(403).json({ ok: false, error: 'You only have permission to edit note folders from your college.' });
  }

  const updateSchema = z.object({
    name: z.string().min(1).max(100).optional(),
    color: z.string().max(30).optional().nullable(),
    parent_id: z.string().uuid().optional().nullable(),
    college: z.string().optional(),
  });

  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: parsed.error.issues[0].message });
  }

  const updateData = { ...parsed.data };
  if (!isGlobalAdmin) {
    delete updateData.college;
  } else if (updateData.college) {
    await ensureCollegeExists(updateData.college);
  }

  const { data, error } = await supabase
    .from('note_folders')
    .update(updateData)
    .eq('id', parsedId.data)
    .select()
    .single();

  if (error) {
    console.error('Error updating note folder:', error);
    return res.status(500).json({ ok: false, error: 'Failed to update note folder' });
  }

  if (data) {
    await upsertAzure('note_folders', data);
  }
  appCache.invalidateTags(['notes', 'note_folders']);
  return res.json({ ok: true, folder: data });
});

router.delete('/notes/folders/:id', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid folder id' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const supabase = createAdminClient();
  const { data: existing } = await supabase
    .from('note_folders')
    .select('college')
    .eq('id', parsedId.data)
    .single();

  if (!existing) {
    return res.status(404).json({ ok: false, error: 'Folder not found' });
  }

  const folderCollege = existing.college || DEFAULT_COLLEGE;
  if (!isGlobalAdmin && folderCollege.trim().toUpperCase() !== userCollege.trim().toUpperCase()) {
    return res.status(403).json({ ok: false, error: 'You only have permission to delete note folders from your college.' });
  }

  const { error } = await supabase
    .from('note_folders')
    .delete()
    .eq('id', parsedId.data);

  if (error) {
    console.error('Error deleting note folder:', error);
    return res.status(500).json({ ok: false, error: 'Failed to delete note folder' });
  }

  await deleteAzure('note_folders', parsedId.data);
  appCache.invalidateTags(['notes', 'note_folders']);
  return res.json({ ok: true });
});

router.post('/notes/batch', async (req: AuthedRequest, res: Response) => {
  const parsed = batchNotesSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: parsed.error.issues[0].message });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  if (isGlobalAdmin && (!parsed.data.college || parsed.data.college.trim().toUpperCase() === 'ALL' || parsed.data.college.trim().toUpperCase() === 'ALL CAMPUSES')) {
    return res.status(400).json({ ok: false, error: 'A specific campus is required for uploading semester notes.' });
  }

  const collegeToSave = isGlobalAdmin ? parsed.data.college : userCollege;

  await ensureCollegeExists(collegeToSave);

  const { code, subject, year, semester, branch, folder_id, folder_name, files } = parsed.data;
  const rows = files.map(file => ({
    title: file.title,
    code,
    subject: subject || code,
    year,
    semester,
    branch: branch || 'All Branches',
    pdf_url: file.pdf_url,
    file_size: file.file_size || 'PDF Document',
    page_count: file.page_count || null,
    folder_id: folder_id || null,
    folder_name: folder_name || null,
    author: 'CampusCoder Academic Team',
    tags: [],
    topics: [],
    highlights: [],
    college: collegeToSave,
    is_active: true,
  }));

  const supabase = createAdminClient();
  let { data, error } = await supabase.from('notes').insert(rows).select();

  if (error && (error.code === 'PGRST204' || error.message?.includes('folder_id') || error.message?.includes('schema cache'))) {
    console.warn('[Supabase] folder_id column not yet in Supabase schema cache. Retrying insert without folder fields until migration is executed in Supabase SQL editor.');
    const fallbackRows = rows.map(({ folder_id: _f, folder_name: _fn, ...rest }) => rest);
    const fallbackResult = await supabase.from('notes').insert(fallbackRows).select();
    data = fallbackResult.data;
    error = fallbackResult.error;
  }

  if (error) {
    console.error('Error batch inserting notes:', error);
    return res.status(500).json({ ok: false, error: 'Failed to batch upload notes: ' + error.message });
  }

  await upsertManyAzure('notes', data || []);
  appCache.invalidateTags(['notes']);
  return res.status(201).json({ ok: true, notes: data || [] });
});

router.get('/notes', async (req: AuthedRequest, res: Response) => {
  const supabase = createAdminClient();
  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const { data, error } = await supabase
    .from('notes')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    if (error.code === 'PGRST205' || error.message?.includes('Could not find the table')) {
      console.warn('[Admin] public.notes table not yet created in Supabase.');
      return res.json({ ok: true, notes: [] });
    }
    console.error('Error fetching admin notes:', error);
    return res.status(500).json({ ok: false, error: 'Failed to load notes' });
  }

  let notes = (data || []).map((n: any) => ({ ...n, college: n.college || DEFAULT_COLLEGE }));
  const targetCollege = (req.query.college as string | undefined)?.trim();
  if (targetCollege && targetCollege.toLowerCase() !== 'all') {
    notes = notes.filter((n: any) => (n.college || DEFAULT_COLLEGE).toUpperCase() === targetCollege.toUpperCase());
  } else if (!isGlobalAdmin) {
    notes = notes.filter((n: any) => (n.college || DEFAULT_COLLEGE).toUpperCase() === userCollege.toUpperCase());
  }

  return res.json({ ok: true, notes });
});

router.get('/notes/:id', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid note id' });
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('notes')
    .select('*')
    .eq('id', parsedId.data)
    .single();

  if (error || !data) {
    return res.status(404).json({ ok: false, error: 'Note not found' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;
  const noteCollege = (data as any).college || DEFAULT_COLLEGE;

  if (!isGlobalAdmin && noteCollege.trim().toUpperCase() !== userCollege.trim().toUpperCase()) {
    return res.status(403).json({ ok: false, error: 'You only have permission to view notes from your college.' });
  }

  return res.json({ ok: true, note: data });
});

router.post('/notes', async (req: AuthedRequest, res: Response) => {
  const parsed = noteSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: parsed.error.issues[0].message });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  if (isGlobalAdmin && (!parsed.data.college || parsed.data.college.trim().toUpperCase() === 'ALL' || parsed.data.college.trim().toUpperCase() === 'ALL CAMPUSES')) {
    return res.status(400).json({ ok: false, error: 'A specific campus is required for semester notes. Notes must be associated with a particular campus.' });
  }

  const collegeToSave = isGlobalAdmin ? parsed.data.college : userCollege;

  await ensureCollegeExists(collegeToSave);

  const supabase = createAdminClient();
  const notePayload = {
    ...parsed.data,
    college: collegeToSave,
  };

  let { data, error } = await supabase
    .from('notes')
    .insert([notePayload])
    .select()
    .single();

  if (error && (error.code === 'PGRST204' || error.message?.includes('folder_id') || error.message?.includes('schema cache'))) {
    console.warn('[Supabase] folder_id column not yet in Supabase schema cache. Retrying single note insert without folder fields.');
    const { folder_id: _f, folder_name: _fn, ...rest } = notePayload;
    const fallbackResult = await supabase
      .from('notes')
      .insert([rest])
      .select()
      .single();
    data = fallbackResult.data;
    error = fallbackResult.error;
  }

  if (error) {
    console.error('Error creating note:', error);
    return res.status(500).json({ ok: false, error: 'Failed to create note: ' + error.message });
  }

  if (data) {
    await upsertAzure('notes', data);
  }
  appCache.invalidateTags(['notes']);
  return res.status(201).json({ ok: true, note: data });
});

router.put('/notes/:id', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid note id' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const supabase = createAdminClient();
  const { data: existing, error: fetchErr } = await supabase
    .from('notes')
    .select('college')
    .eq('id', parsedId.data)
    .single();

  if (fetchErr || !existing) {
    return res.status(404).json({ ok: false, error: 'Note not found' });
  }

  const noteCollege = existing.college || DEFAULT_COLLEGE;
  if (!isGlobalAdmin && noteCollege.trim().toUpperCase() !== userCollege.trim().toUpperCase()) {
    return res.status(403).json({ ok: false, error: 'You only have permission to edit notes from your college.' });
  }

  const parsed = noteSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: parsed.error.issues[0].message });
  }

  if (isGlobalAdmin && parsed.data.college && (parsed.data.college.trim().toUpperCase() === 'ALL' || parsed.data.college.trim().toUpperCase() === 'ALL CAMPUSES')) {
    return res.status(400).json({ ok: false, error: 'A specific campus is required for semester notes. Notes cannot be assigned to an unassigned or global campus.' });
  }

  const collegeToSave = isGlobalAdmin ? (parsed.data.college || noteCollege) : userCollege;
  await ensureCollegeExists(collegeToSave);

  const notePayload = {
    ...parsed.data,
    college: collegeToSave,
  };

  let { data, error } = await supabase
    .from('notes')
    .update(notePayload)
    .eq('id', parsedId.data)
    .select()
    .single();

  if (error && (error.code === 'PGRST204' || error.message?.includes('folder_id') || error.message?.includes('schema cache'))) {
    console.warn('[Supabase] folder_id column not yet in Supabase schema cache. Retrying update without folder fields.');
    const { folder_id: _f, folder_name: _fn, ...rest } = notePayload;
    const fallbackResult = await supabase
      .from('notes')
      .update(rest)
      .eq('id', parsedId.data)
      .select()
      .single();
    data = fallbackResult.data;
    error = fallbackResult.error;
  }

  if (error) {
    console.error('Error updating note:', error);
    return res.status(500).json({ ok: false, error: 'Failed to update note: ' + error.message });
  }

  if (data) {
    await upsertAzure('notes', data);
  }
  appCache.invalidateTags(['notes']);
  return res.json({ ok: true, note: data });
});

router.patch('/notes/:id/toggle', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid note id' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const supabase = createAdminClient();
  const { data: current, error: getErr } = await supabase
    .from('notes')
    .select('is_active, college')
    .eq('id', parsedId.data)
    .single();

  if (getErr || !current) {
    return res.status(404).json({ ok: false, error: 'Note not found' });
  }

  const noteCollege = current.college || DEFAULT_COLLEGE;
  if (!isGlobalAdmin && noteCollege.trim().toUpperCase() !== userCollege.trim().toUpperCase()) {
    return res.status(403).json({ ok: false, error: 'You only have permission to modify notes from your college.' });
  }

  const { error: updateErr } = await supabase
    .from('notes')
    .update({ is_active: !current.is_active })
    .eq('id', parsedId.data);

  if (updateErr) {
    return res.status(500).json({ ok: false, error: 'Failed to toggle note status' });
  }

  await upsertAzure('notes', { id: parsedId.data, is_active: !current.is_active });
  appCache.invalidateTags(['notes']);
  return res.json({ ok: true, is_active: !current.is_active });
});

router.delete('/notes/:id', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid note id' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const supabase = createAdminClient();
  const { data: existing } = await supabase
    .from('notes')
    .select('college')
    .eq('id', parsedId.data)
    .single();

  if (!existing) {
    return res.status(404).json({ ok: false, error: 'Note not found' });
  }

  const noteCollege = existing.college || DEFAULT_COLLEGE;
  if (!isGlobalAdmin && noteCollege.trim().toUpperCase() !== userCollege.trim().toUpperCase()) {
    return res.status(403).json({ ok: false, error: 'You only have permission to delete notes from your college.' });
  }

  const { error } = await supabase
    .from('notes')
    .delete()
    .eq('id', parsedId.data);

  if (error) {
    console.error('Error deleting note:', error);
    return res.status(500).json({ ok: false, error: 'Failed to delete note' });
  }

  await deleteAzure('notes', parsedId.data);
  appCache.invalidateTags(['notes']);
  return res.json({ ok: true });
});

router.put('/notes/subject/:code', async (req: AuthedRequest, res: Response) => {
  const code = req.params.code;
  if (!code) {
    return res.status(400).json({ ok: false, error: 'Subject code is required' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const updateSubjectSchema = z.object({
    newCode: z.string().min(1).max(20).optional(),
    subject: z.string().min(1).max(100).optional(),
    year: z.enum(['1st-year', '2nd-year', '3rd-year', '4th-year']).optional(),
    semester: z.string().optional(),
    branch: z.string().optional(),
  });

  const parsed = updateSubjectSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: parsed.error.issues[0].message });
  }

  const { newCode, subject, year, semester, branch } = parsed.data;
  const updates: any = {};
  if (newCode) updates.code = newCode.toUpperCase();
  if (subject) updates.subject = subject;
  if (year) updates.year = year;
  if (semester) updates.semester = semester;
  if (branch) updates.branch = branch;

  const supabase = createAdminClient();

  if (Object.keys(updates).length > 0) {
    let query = supabase.from('notes').update(updates).eq('code', code);
    if (!isGlobalAdmin) {
      query = query.eq('college', userCollege);
    }
    const { error: notesErr } = await query;

    if (notesErr) {
      console.error('Error updating subject notes:', notesErr);
      return res.status(500).json({ ok: false, error: 'Failed to update subject notes: ' + notesErr.message });
    }
  }

  if (newCode && newCode.toUpperCase() !== code.toUpperCase()) {
    let folderQuery = supabase
      .from('note_folders')
      .update({ subject_code: newCode.toUpperCase() })
      .eq('subject_code', code);
    if (!isGlobalAdmin) {
      folderQuery = folderQuery.eq('college', userCollege);
    }
    const { error: foldersErr } = await folderQuery;

    if (foldersErr && foldersErr.code !== 'PGRST205') {
      console.warn('[Admin] Warning updating note_folders subject code:', foldersErr.message);
    }
  }

  appCache.invalidateTags(['notes', 'note_folders']);
  return res.json({ ok: true });
});

router.delete('/notes/subject/:code', async (req: AuthedRequest, res: Response) => {
  const code = req.params.code;
  if (!code) {
    return res.status(400).json({ ok: false, error: 'Subject code is required' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const supabase = createAdminClient();

  let notesQuery = supabase.from('notes').delete().eq('code', code);
  let foldersQuery = supabase.from('note_folders').delete().eq('subject_code', code);
  if (!isGlobalAdmin) {
    notesQuery = notesQuery.eq('college', userCollege);
    foldersQuery = foldersQuery.eq('college', userCollege);
  }

  const { error: notesErr } = await notesQuery;

  if (notesErr) {
    console.error('Error deleting subject notes:', notesErr);
    return res.status(500).json({ ok: false, error: 'Failed to delete subject notes: ' + notesErr.message });
  }

  const { error: foldersErr } = await foldersQuery;

  if (foldersErr && foldersErr.code !== 'PGRST205') {
    console.warn('[Admin] Warning deleting note_folders for subject:', foldersErr.message);
  }

  appCache.invalidateTags(['notes', 'note_folders']);
  return res.json({ ok: true });
});

router.post('/notes/seed', async (_req: Request, res: Response) => {
  const supabase = createAdminClient();

  const seedNotes = [
    {
      title: 'Engineering Mathematics - I (Calculus & Linear Algebra)',
      code: 'MATH101',
      subject: 'Engineering Mathematics',
      year: '1st-year',
      semester: 'sem-1',
      branch: 'All Branches',
      description: 'Foundational calculus, linear algebra, matrices, rank, eigenvalues, and multivariable functions essential for all engineering branches.',
      pdf_url: 'https://tutorial.math.lamar.edu/pdf/Calculus_Cheat_Sheet_All.pdf',
      file_size: '4.8 MB',
      page_count: 52,
      author: 'Prof. Sharma (Mathematics Dept)',
      tags: ['Calculus', 'Linear Algebra', 'Matrices', 'Eigenvalues', 'Limits'],
      topics: [
        { title: 'Module 1: Matrix Theory & Linear Algebra', subtopics: ['Matrix Rank & Echelon Form', 'System of Linear Equations', 'Eigenvalues & Eigenvectors'] },
        { title: 'Module 2: Differential Calculus', subtopics: ['Rolle’s & Mean Value Theorems', 'Taylor’s & Maclaurin’s Series', 'Indeterminate Forms'] },
        { title: 'Module 3: Multivariable Calculus', subtopics: ['Partial Derivatives', 'Total Differential', 'Jacobians', 'Maxima & Minima'] }
      ],
      highlights: ['Complete formula sheets for Cayley-Hamilton & Eigenvalues', 'Handwritten step-by-step solved PYQs from last 5 years', 'Quick revision cheat sheet for partial derivatives and Jacobians'],
      is_active: true
    },
    {
      title: 'Programming for Problem Solving in C',
      code: 'CS101',
      subject: 'Programming in C',
      year: '1st-year',
      semester: 'sem-1',
      branch: 'All Branches',
      description: 'Structured programming fundamentals in C covering variables, pointers, dynamic memory allocation, structs, and file handling.',
      pdf_url: 'https://www.unf.edu/~wkloster/2220/ppts/cprogramming_tutorial.pdf',
      file_size: '3.6 MB',
      page_count: 64,
      author: 'CampusCoder Academic Team',
      tags: ['C Language', 'Pointers', 'Arrays', 'Structures', 'Memory Allocation'],
      topics: [
        { title: 'Module 1: C Basics & Control Flow', subtopics: ['Data Types & Operators', 'Conditional Statements (if-else, switch)', 'Loops (for, while, do-while)'] },
        { title: 'Module 2: Arrays, Strings & Pointers', subtopics: ['1D and 2D Arrays', 'String Manipulation Library Functions', 'Pointer Arithmetic & Double Pointers'] },
        { title: 'Module 3: Structures & File I/O', subtopics: ['Struct vs Union', 'DMA (malloc, calloc, realloc, free)', 'File Operations (fopen, fread, fwrite)'] }
      ],
      highlights: ['Visual memory layout diagrams for Pointer Arithmetic and Dynamic Allocation', '30+ tested executable C program templates for lab exams', 'Common viva-voce questions with answers for end-semester practicals'],
      is_active: true
    },
    {
      title: 'Data Structures and Algorithms (Handwritten Complete Notes)',
      code: 'CS201',
      subject: 'Data Structures & Algorithms',
      year: '2nd-year',
      semester: 'sem-3',
      branch: 'CSE / IT',
      description: 'Comprehensive handwritten guide covering linear data structures, binary search trees, AVL trees, graphs, heaps, dynamic programming, and complexity analysis.',
      pdf_url: 'https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/resources/mit6_006s20_lec01/',
      file_size: '6.2 MB',
      page_count: 88,
      author: 'CampusCoder Tech Team',
      tags: ['DSA', 'Trees', 'Graphs', 'Dynamic Programming', 'Complexity'],
      topics: [
        { title: 'Module 1: Linear Structures & Stacks/Queues', subtopics: ['Singly, Doubly, Circular Linked Lists', 'Stack Applications (Infix to Postfix)', 'Queue & Deque Implementations'] },
        { title: 'Module 2: Non-Linear Structures (Trees & Heaps)', subtopics: ['Binary Search Trees (BST) Traversal', 'AVL Tree Rotations', 'Min/Max Heap Operations & HeapSort'] },
        { title: 'Module 3: Graph Algorithms & Dynamic Programming', subtopics: ['BFS & DFS Traversals', 'Dijkstra & Kruskal MST', '0/1 Knapsack & LCS Problems'] }
      ],
      highlights: ['Clean ASCII and handwritten tree rotation diagrams', 'Time and space complexity cheat sheet for all standard operations', 'Curated LeetCode problem mappings with matching theory modules'],
      is_active: true
    },
    {
      title: 'Database Management Systems (DBMS) Comprehensive Guide',
      code: 'CS204',
      subject: 'DBMS',
      year: '2nd-year',
      semester: 'sem-4',
      branch: 'CSE / IT',
      description: 'Relational algebra, SQL query optimization, ER modeling, B+ Trees indexing, 1NF to BCNF Normalization, and ACID transaction concurrency protocols.',
      pdf_url: 'https://web.stanford.edu/class/cs145/notes/cs145-notes.pdf',
      file_size: '5.1 MB',
      page_count: 72,
      author: 'Prof. R. Verma (CSE Dept)',
      tags: ['DBMS', 'SQL', 'Normalization', 'Transactions', 'Indexing'],
      topics: [
        { title: 'Module 1: ER Modeling & Relational Algebra', subtopics: ['ER to Relational Schema Mapping', 'Relational Algebra Operations', 'Integrity Constraints'] },
        { title: 'Module 2: SQL & Schema Normalization', subtopics: ['Complex Joins, Subqueries & Aggregations', 'Functional Dependencies & Candidate Keys', '1NF, 2NF, 3NF, BCNF Decomposition'] },
        { title: 'Module 3: Transactions & Concurrency Control', subtopics: ['ACID Properties', 'Serializability & Precedence Graphs', 'Two-Phase Locking (2PL) & Deadlocks'] }
      ],
      highlights: ['Step-by-step BCNF and 3NF decomposition solver tables', 'SQL query templates for multi-table joins and subquery optimizations', 'Concurrency control conflict serializability practice questions'],
      is_active: true
    }
  ];

  const { data, error } = await supabase.from('notes').insert(seedNotes).select();

  if (error) {
    console.error('Error seeding notes:', error);
    return res.status(500).json({ ok: false, error: 'Failed to seed notes' });
  }

  await upsertManyAzure('notes', data || []);
  appCache.invalidateTags(['notes']);
  return res.json({ ok: true, message: `Successfully seeded ${seedNotes.length} engineering subject handbooks!` });
});

// GET /api/admin/system/telemetry - Live infrastructure health, metrics, and logs
router.get('/system/telemetry', async (_req: Request, res: Response) => {
  try {
    const telemetry = await getSystemTelemetry();
    return res.json({ ok: true, ...telemetry });
  } catch (err: any) {
    console.error('[Admin System Telemetry] Error:', err);
    return res.status(500).json({ ok: false, error: err.message || 'Failed to fetch telemetry' });
  }
});

export { router as adminRouter };

