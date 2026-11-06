import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import path from 'path';
import { createAdminClient } from '../utils/supabase/admin';
import { getOptionalSession, requireAuth, type AuthedRequest } from '../middleware/auth';
import { cacheRoute, appCache } from '../lib/cache';
import { hackathonRegisterSchema } from '../lib/validation';
import { DEFAULT_COLLEGE } from '../lib/collegesHelper';
import {
  collegeMatchesHackathon,
  isPsReleased,
  isRegistrationOpen,
  profileIsComplete,
} from '../lib/hackathonScope';
import { uploadToAzureBlob, isAzureStorageConfigured } from '../lib/azureStorage';
import { validateMagicBytes, generateSecureFilename } from '../lib/uploadSecurity';
import { buildExcelReport } from '../lib/hackathonAts';

const router = Router();

function isMissingTable(err: any) {
  return Boolean(
    err &&
      (err.code === 'PGRST205' ||
        err.message?.includes('Could not find the table') ||
        err.message?.includes('schema cache'))
  );
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function publicHackathon(row: any, now = new Date()) {
  const psReleased = isPsReleased(row.ps_release_at, now);
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    short_description: row.short_description,
    full_description: row.full_description,
    college: row.college || DEFAULT_COLLEGE,
    mode: row.mode,
    min_team_size: row.min_team_size,
    max_team_size: row.max_team_size,
    registration_opens_at: row.registration_opens_at,
    registration_deadline: row.registration_deadline,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    ps_release_at: row.ps_release_at,
    ps_released: psReleased,
    banner_url: row.banner_url,
    venue: row.venue,
    prize_pool: row.prize_pool,
    rules: row.rules,
    status: row.status,
    created_at: row.created_at,
    registration_open: isRegistrationOpen(row, now),
  };
}

async function loadPublishedBySlug(slug: string) {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('hackathons')
    .select('*')
    .eq('slug', slug)
    .in('status', ['published', 'closed', 'completed'])
    .maybeSingle();
  return { data, error };
}

router.get('/', cacheRoute(30, ['hackathons'], 20), async (req: Request, res: Response) => {
  const { profile } = await getOptionalSession(req as AuthedRequest, res);
  const targetCollege =
    profile?.role === 'student' || profile?.role === 'organizer'
      ? profile.college || DEFAULT_COLLEGE
      : ((req.query.college as string | undefined)?.trim() || null);

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('hackathons')
    .select('*')
    .in('status', ['published', 'closed', 'completed'])
    .order('starts_at', { ascending: true });

  if (error) {
    if (isMissingTable(error)) {
      return res.json({ ok: true, hackathons: [] });
    }
    console.error('Error fetching hackathons:', error);
    return res.status(500).json({ ok: false, error: 'Failed to load hackathons' });
  }

  const now = new Date();
  let list = (data || []).map((row) => publicHackathon(row, now));
  if (targetCollege && targetCollege.toLowerCase() !== 'all') {
    list = list.filter((h) => collegeMatchesHackathon(h.college, targetCollege));
  }

  return res.json({ ok: true, hackathons: list });
});

router.get('/:slug', async (req: Request, res: Response) => {
  const slug = String(req.params.slug || '').trim();
  if (!slug) {
    return res.status(400).json({ ok: false, error: 'Invalid hackathon' });
  }

  const { data, error } = await loadPublishedBySlug(slug);
  if (error) {
    if (isMissingTable(error)) {
      return res.status(404).json({ ok: false, error: 'Hackathon not found' });
    }
    return res.status(500).json({ ok: false, error: 'Failed to load hackathon' });
  }
  if (!data) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const now = new Date();
  const payload = publicHackathon(data, now);
  const supabase = createAdminClient();

  const [{ count: teamCount }, psResult] = await Promise.all([
    supabase
      .from('hackathon_teams')
      .select('id', { count: 'exact', head: true })
      .eq('hackathon_id', data.id)
      .eq('status', 'registered'),
    payload.ps_released
      ? supabase
          .from('hackathon_problem_statements')
          .select('id, title, description, file_url, track, created_at')
          .eq('hackathon_id', data.id)
          .order('created_at', { ascending: true })
      : Promise.resolve({ data: [] as any[], error: null }),
  ]);

  return res.json({
    ok: true,
    hackathon: {
      ...payload,
      team_count: teamCount || 0,
      problem_statements: payload.ps_released ? psResult.data || [] : [],
    },
  });
});

router.get('/:slug/lookup-student', requireAuth, async (req: AuthedRequest, res: Response) => {
  const slug = String(req.params.slug || '').trim();
  const query = String(req.query.q || req.query.email || '').trim();
  if (query.length < 2) {
    return res.status(400).json({ ok: false, error: 'Enter a CampusCoder email or name to search.' });
  }

  const { data: hackathon, error } = await loadPublishedBySlug(slug);
  if (error || !hackathon) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const supabase = createAdminClient();
  const looksLikeEmail = query.includes('@');
  let studentsQuery = supabase
    .from('profiles')
    .select('id, full_name, email, college, role')
    .eq('role', 'student')
    .limit(8);

  if (looksLikeEmail) {
    studentsQuery = studentsQuery.eq('email', normalizeEmail(query));
  } else {
    studentsQuery = studentsQuery.ilike('full_name', `%${query}%`);
  }

  const { data: students, error: searchErr } = await studentsQuery;
  if (searchErr) {
    return res.status(500).json({ ok: false, error: 'Failed to search students' });
  }

  const matches = (students || [])
    .filter((s) => {
      const complete = profileIsComplete(s);
      return complete.ok && collegeMatchesHackathon(hackathon.college, s.college);
    })
    .map((s) => ({
      id: s.id,
      full_name: s.full_name,
      email: s.email,
      college: s.college,
    }));

  if (looksLikeEmail && matches.length === 0) {
    const { data: anyUser } = await supabase
      .from('profiles')
      .select('id, full_name, email, college, role')
      .eq('email', normalizeEmail(query))
      .maybeSingle();

    if (!anyUser) {
      return res.status(404).json({
        ok: false,
        error: 'This email is not registered on CampusCoder. Ask your teammate to sign up first.',
      });
    }
    const complete = profileIsComplete(anyUser);
    if (!complete.ok) {
      return res.status(400).json({ ok: false, error: complete.error });
    }
    if (anyUser.role !== 'student') {
      return res.status(400).json({
        ok: false,
        error: 'Teammates must be student accounts registered on CampusCoder.',
      });
    }
    if (!collegeMatchesHackathon(hackathon.college, anyUser.college)) {
      return res.status(400).json({
        ok: false,
        error: 'This student belongs to a different campus. Teammates must be from the same organization.',
      });
    }
  }

  return res.json({ ok: true, students: matches });
});

router.get('/:slug/my-team', requireAuth, async (req: AuthedRequest, res: Response) => {
  const slug = String(req.params.slug || '').trim();
  const { data: hackathon, error } = await loadPublishedBySlug(slug);
  if (error || !hackathon) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const supabase = createAdminClient();
  const { data: membership } = await supabase
    .from('hackathon_team_members')
    .select('id, role, team_id, email, full_name, college')
    .eq('hackathon_id', hackathon.id)
    .eq('user_id', req.user!.id)
    .maybeSingle();

  if (!membership) {
    return res.json({ ok: true, team: null });
  }

  const [{ data: team }, { data: members }] = await Promise.all([
    supabase.from('hackathon_teams').select('*').eq('id', membership.team_id).single(),
    supabase
      .from('hackathon_team_members')
      .select('id, role, email, full_name, college, user_id, joined_at')
      .eq('team_id', membership.team_id)
      .order('joined_at', { ascending: true }),
  ]);

  return res.json({
    ok: true,
    team: team
      ? {
          ...team,
          members: members || [],
          my_role: membership.role,
        }
      : null,
  });
});

router.post('/:slug/register', requireAuth, async (req: AuthedRequest, res: Response) => {
  const slug = String(req.params.slug || '').trim();
  const parsed = hackathonRegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: parsed.error.issues[0].message });
  }

  const { data: hackathon, error } = await loadPublishedBySlug(slug);
  if (error || !hackathon) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  if (!isRegistrationOpen(hackathon)) {
    return res.status(400).json({ ok: false, error: 'Registration is not open for this hackathon.' });
  }

  const leaderProfile = req.profile;
  if (!leaderProfile) {
    return res.status(401).json({ ok: false, error: 'Authentication required' });
  }

  const leaderComplete = profileIsComplete(leaderProfile);
  if (!leaderComplete.ok) {
    return res.status(400).json({
      ok: false,
      error: 'Complete your CampusCoder profile (name, email, campus) before registering.',
    });
  }

  if (!collegeMatchesHackathon(hackathon.college, leaderProfile.college)) {
    return res.status(403).json({
      ok: false,
      error: `This hackathon is limited to ${hackathon.college}. Your campus does not match.`,
    });
  }

  const { team_name, team_size, teammate_emails } = parsed.data;
  if (team_size < hackathon.min_team_size || team_size > hackathon.max_team_size) {
    return res.status(400).json({
      ok: false,
      error: `Team size must be between ${hackathon.min_team_size} and ${hackathon.max_team_size}.`,
    });
  }

  const uniqueTeammates = Array.from(new Set(teammate_emails.map(normalizeEmail))).filter(Boolean);
  const leaderEmail = normalizeEmail(leaderProfile.email || req.user?.email || '');
  if (uniqueTeammates.includes(leaderEmail)) {
    return res.status(400).json({ ok: false, error: 'Do not add yourself as a teammate.' });
  }
  if (uniqueTeammates.length !== team_size - 1) {
    return res.status(400).json({
      ok: false,
      error: `Select exactly ${team_size - 1} teammate${team_size - 1 === 1 ? '' : 's'} for a team of ${team_size}.`,
    });
  }

  const supabase = createAdminClient();

  const { data: existingMember } = await supabase
    .from('hackathon_team_members')
    .select('id')
    .eq('hackathon_id', hackathon.id)
    .eq('user_id', req.user!.id)
    .maybeSingle();

  if (existingMember) {
    return res.status(409).json({ ok: false, error: 'You are already registered on a team for this hackathon.' });
  }

  const teammateProfiles: Array<{
    id: string;
    full_name: string;
    email: string;
    college: string;
  }> = [];

  for (const email of uniqueTeammates) {
    const { data: teammate } = await supabase
      .from('profiles')
      .select('id, full_name, email, college, role')
      .eq('email', email)
      .maybeSingle();

    if (!teammate) {
      return res.status(400).json({
        ok: false,
        error: `${email} is not registered on CampusCoder. Ask them to create an account first.`,
      });
    }
    const complete = profileIsComplete(teammate);
    if (!complete.ok) {
      return res.status(400).json({ ok: false, error: `${email}: ${complete.error}` });
    }
    if (!collegeMatchesHackathon(hackathon.college, teammate.college)) {
      return res.status(400).json({
        ok: false,
        error: `${email} belongs to a different campus. Teammates must be from ${hackathon.college}.`,
      });
    }

    const { data: alreadyOnTeam } = await supabase
      .from('hackathon_team_members')
      .select('id')
      .eq('hackathon_id', hackathon.id)
      .eq('user_id', teammate.id)
      .maybeSingle();

    if (alreadyOnTeam) {
      return res.status(409).json({
        ok: false,
        error: `${teammate.full_name} is already on another team for this hackathon.`,
      });
    }

    teammateProfiles.push({
      id: teammate.id,
      full_name: (teammate.full_name || '').trim(),
      email,
      college: (teammate.college || '').trim(),
    });
  }

  const { data: team, error: teamErr } = await supabase
    .from('hackathon_teams')
    .insert([
      {
        hackathon_id: hackathon.id,
        name: team_name.trim(),
        team_size,
        leader_id: req.user!.id,
        status: 'registered',
      },
    ])
    .select()
    .single();

  if (teamErr || !team) {
    if (isMissingTable(teamErr)) {
      return res.status(503).json({
        ok: false,
        error: 'Hackathon tables are not set up yet. Run migration 20261030000000_create_hackathons.sql.',
      });
    }
    console.error('Hackathon team create error:', teamErr);
    return res.status(500).json({ ok: false, error: 'Failed to create team' });
  }

  const memberRows = [
    {
      team_id: team.id,
      hackathon_id: hackathon.id,
      user_id: req.user!.id,
      email: leaderEmail,
      full_name: (leaderProfile.full_name || '').trim(),
      college: (leaderProfile.college || '').trim(),
      role: 'leader' as const,
    },
    ...teammateProfiles.map((mate) => ({
      team_id: team.id,
      hackathon_id: hackathon.id,
      user_id: mate.id,
      email: mate.email,
      full_name: mate.full_name,
      college: mate.college,
      role: 'member' as const,
    })),
  ];

  const { error: membersErr } = await supabase.from('hackathon_team_members').insert(memberRows);
  if (membersErr) {
    await supabase.from('hackathon_teams').delete().eq('id', team.id);
    console.error('Hackathon members create error:', membersErr);
    if (membersErr.code === '23505') {
      return res.status(409).json({
        ok: false,
        error: 'One of the selected students is already registered for this hackathon.',
      });
    }
    return res.status(500).json({ ok: false, error: 'Failed to add teammates. Team was not saved.' });
  }

  appCache.invalidateTags(['hackathons']);
  return res.status(201).json({
    ok: true,
    team: {
      ...team,
      members: memberRows,
    },
  });
});

const submissionDocUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (['.pdf', '.pptx', '.docx', '.zip'].includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF, PPTX, and DOCX documents are allowed.'));
    }
  },
});

// Upload submission deck / document to Microsoft Azure Blob Storage
router.post(
  '/:slug/upload-doc',
  requireAuth,
  submissionDocUpload.single('file'),
  async (req: AuthedRequest, res: Response) => {
    const slug = String(req.params.slug || '').trim();
    if (!req.file) {
      return res.status(400).json({ ok: false, error: 'No document file uploaded' });
    }

    if (!validateMagicBytes(req.file.buffer, 'document')) {
      return res.status(400).json({
        ok: false,
        error: 'Security validation failed: File content does not match allowed document signature.',
      });
    }

    const { data: hackathon, error } = await loadPublishedBySlug(slug);
    if (error || !hackathon) {
      return res.status(404).json({ ok: false, error: 'Hackathon not found' });
    }

    const rawExt = path.extname(req.file.originalname) || '.pdf';
    const cleanExt = rawExt.replace(/[^a-zA-Z0-9.]/g, '').toLowerCase() || '.pdf';
    const blobPath = `submissions/${slug}/${generateSecureFilename(req.file.originalname, cleanExt)}`;
    const contentType = req.file.mimetype || 'application/pdf';

    // 1. Upload to Microsoft Azure Blob Storage
    if (isAzureStorageConfigured()) {
      try {
        const azureUrl = await uploadToAzureBlob(
          'hackathon-submissions',
          blobPath,
          req.file.buffer,
          contentType
        );
        if (azureUrl) {
          return res.json({
            ok: true,
            url: azureUrl,
            filename: req.file.originalname,
            provider: 'azure_blob',
          });
        }
      } catch (azErr: any) {
        console.warn('[Upload] Azure Blob upload failed, falling back:', azErr.message);
      }
    }

    // 2. Fallback to Supabase Storage if Azure is not configured
    try {
      const supabase = createAdminClient();
      const { error: sbErr } = await supabase.storage
        .from('documents')
        .upload(blobPath, req.file.buffer, {
          contentType,
          upsert: true,
        });

      if (!sbErr) {
        const { data: publicUrlData } = supabase.storage.from('documents').getPublicUrl(blobPath);
        return res.json({
          ok: true,
          url: publicUrlData.publicUrl,
          filename: req.file.originalname,
          provider: 'supabase',
        });
      }
    } catch {
      // Fallback
    }

    // Demo/offline fallback response
    return res.json({
      ok: true,
      url: `https://campuscoder.blob.core.windows.net/hackathon-submissions/${blobPath}`,
      filename: req.file.originalname,
      provider: 'demo_blob',
    });
  }
);

// Get all submissions for a hackathon
router.get('/:slug/submissions', async (req: Request, res: Response) => {
  const slug = String(req.params.slug || '').trim();
  const { data: hackathon, error } = await loadPublishedBySlug(slug);
  if (error || !hackathon) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const supabase = createAdminClient();
  const { data: subs, error: subErr } = await (supabase.from('hackathon_submissions' as any) as any)
    .select(`
      id,
      project_title,
      project_description,
      github_url,
      demo_url,
      video_url,
      document_url,
      document_filename,
      tech_stack,
      created_at,
      team_id,
      hackathon_teams (id, name),
      hackathon_problem_statements (id, title, track)
    `)
    .eq('hackathon_id', hackathon.id)
    .order('created_at', { ascending: false });

  if (subErr) {
    if (isMissingTable(subErr)) {
      return res.json({ ok: true, submissions: [] });
    }
    return res.status(500).json({ ok: false, error: 'Failed to load submissions' });
  }

  const list = (subs || []).map((s: any) => ({
    id: s.id,
    hackathon_id: hackathon.id,
    team_id: s.team_id,
    team_name: s.hackathon_teams?.name || 'Team',
    project_title: s.project_title,
    project_description: s.project_description || '',
    github_url: s.github_url || '',
    demo_url: s.demo_url || null,
    video_url: s.video_url || null,
    document_url: s.document_url || null,
    document_filename: s.document_filename || null,
    tech_stack: s.tech_stack || [],
    problem_statement_id: s.hackathon_problem_statements?.id || null,
    problem_statement_title: s.hackathon_problem_statements?.title || null,
    track: s.hackathon_problem_statements?.track || null,
    submitted_at: s.created_at,
    members: [],
  }));

  return res.json({ ok: true, submissions: list });
});

// Submit a project for current user's team
router.post('/:slug/submissions', requireAuth, async (req: AuthedRequest, res: Response) => {
  const slug = String(req.params.slug || '').trim();
  const { data: hackathon, error } = await loadPublishedBySlug(slug);
  if (error || !hackathon) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const supabase = createAdminClient();

  // Find team for user
  const { data: membership } = await supabase
    .from('hackathon_team_members')
    .select('team_id')
    .eq('hackathon_id', hackathon.id)
    .eq('user_id', req.user!.id)
    .maybeSingle();

  if (!membership) {
    return res.status(403).json({
      ok: false,
      error: 'You must register a team for this hackathon before submitting a project.',
    });
  }

  const {
    project_title,
    project_description,
    github_url,
    demo_url,
    video_url,
    document_url,
    document_filename,
    tech_stack,
    problem_statement_id,
  } = req.body;

  if (!project_title || !project_title.trim()) {
    return res.status(400).json({ ok: false, error: 'Project title is required' });
  }

  const submissionPayload = {
    hackathon_id: hackathon.id,
    team_id: membership.team_id,
    project_title: project_title.trim(),
    project_description: (project_description || '').trim(),
    github_url: (github_url || '').trim(),
    demo_url: (demo_url || '').trim() || null,
    video_url: (video_url || '').trim() || null,
    document_url: (document_url || '').trim() || null,
    document_filename: (document_filename || '').trim() || null,
    tech_stack: Array.isArray(tech_stack) ? tech_stack : [],
    problem_statement_id: problem_statement_id || null,
    submitted_by: req.user!.id,
    updated_at: new Date().toISOString(),
  };

  const { data: saved, error: upsertErr } = await (supabase.from('hackathon_submissions' as any) as any)
    .upsert(submissionPayload, { onConflict: 'hackathon_id,team_id' })
    .select()
    .single();

  if (upsertErr) {
    if (isMissingTable(upsertErr)) {
      return res.json({ ok: true, submission: submissionPayload, demo: true });
    }
    console.error('Submission save error:', upsertErr);
    return res.status(500).json({ ok: false, error: 'Failed to save submission' });
  }

  return res.json({ ok: true, submission: saved });
});

// Download evaluation Excel report for a completed hackathon
router.get('/:slug/evaluation/report', async (req: Request, res: Response) => {
  const slug = String(req.params.slug || '').trim();
  const { data: hackathon, error } = await loadPublishedBySlug(slug);
  if (error || !hackathon) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const supabase = createAdminClient();
  const { data: evalRecord } = await (supabase.from('hackathon_evaluations' as any) as any)
    .select('*')
    .eq('hackathon_id', hackathon.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (evalRecord && evalRecord.report_url) {
    return res.redirect(evalRecord.report_url);
  }

  // Generate report on the fly
  const sampleResults = evalRecord?.results || [];
  const reportBuffer = await buildExcelReport(hackathon.title, sampleResults);

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="evaluation_${slug}.xlsx"`
  );
  return res.send(reportBuffer);
});

export { router as hackathonsRouter };
