import React from 'react';
import { Router, type Response } from 'express';
import { z } from 'zod';
import { type AuthedRequest } from '../middleware/auth';
import { createAdminClient } from '../utils/supabase/admin';
import { appCache } from '../lib/cache';
import { hackathonSchema, hackathonProblemStatementSchema } from '../lib/validation';
import { upsertAzure, deleteAzure } from '../lib/azureDb';
import { ensureCollegeExists, DEFAULT_COLLEGE } from '../lib/collegesHelper';
import { organizerCanAccessHackathon } from '../lib/hackathonScope';
import { evaluateHackathonSubmissions, buildExcelReport } from '../lib/hackathonAts';
import { sendAppEmail, getAdminEmail } from '../lib/email';
import { BroadcastEmail } from '../components/emails/BroadcastEmail';

const router = Router();
const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idSchema = z.string().regex(uuidRegex, 'Invalid id');

function isMissingTable(err: any) {
  return Boolean(
    err &&
      (err.code === 'PGRST205' ||
        err.message?.includes('Could not find the table') ||
        err.message?.includes('schema cache'))
  );
}

function emptyToNull(value: string | null | undefined) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  return trimmed.length ? trimmed : null;
}

function normalizeHackathonPayload(data: z.infer<typeof hackathonSchema>, college: string, createdBy?: string) {
  return {
    title: data.title.trim(),
    slug: data.slug.trim(),
    short_description: emptyToNull(data.short_description),
    full_description: emptyToNull(data.full_description),
    college,
    club_id: data.club_id || null,
    mode: data.mode,
    min_team_size: data.min_team_size,
    max_team_size: data.max_team_size,
    registration_opens_at: emptyToNull(data.registration_opens_at),
    registration_deadline: emptyToNull(data.registration_deadline),
    starts_at: data.starts_at,
    ends_at: data.ends_at,
    ps_release_at: emptyToNull(data.ps_release_at),
    banner_url: emptyToNull(data.banner_url),
    venue: emptyToNull(data.venue),
    prize_pool: emptyToNull(data.prize_pool),
    rules: emptyToNull(data.rules),
    status: data.status,
    ...(createdBy ? { created_by: createdBy } : {}),
  };
}

async function loadHackathonForStaff(req: AuthedRequest, id: string) {
  const supabase = createAdminClient();
  const { data, error } = await supabase.from('hackathons').select('*').eq('id', id).maybeSingle();
  if (error || !data) {
    return { error: error && isMissingTable(error) ? 'not_found' : error ? 'failed' : 'not_found', data: null as any };
  }
  const isGlobalAdmin = req.profile?.role === 'admin';
  if (!organizerCanAccessHackathon(data.college, req.profile?.college, isGlobalAdmin)) {
    return { error: 'forbidden', data: null as any };
  }
  return { error: null, data };
}

router.get('/', async (req: AuthedRequest, res: Response) => {
  const supabase = createAdminClient();
  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;

  const { data, error } = await supabase
    .from('hackathons')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    if (isMissingTable(error)) {
      return res.json({ ok: true, hackathons: [] });
    }
    console.error('Admin hackathons list error:', error);
    return res.status(500).json({ ok: false, error: 'Failed to load hackathons' });
  }

  let list = data || [];
  const filterCollege = (req.query.college as string | undefined)?.trim();
  if (filterCollege && filterCollege.toLowerCase() !== 'all') {
    list = list.filter((h) => organizerCanAccessHackathon(h.college, filterCollege, false) || (h.college || '').toUpperCase() === 'ALL');
  } else if (!isGlobalAdmin) {
    list = list.filter((h) => organizerCanAccessHackathon(h.college, userCollege, false));
  }

  return res.json({ ok: true, hackathons: list });
});

router.get('/:id', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid hackathon id' });
  }

  const loaded = await loadHackathonForStaff(req, parsedId.data);
  if (loaded.error === 'forbidden') {
    return res.status(403).json({ ok: false, error: 'You can only manage hackathons for your campus.' });
  }
  if (loaded.error === 'not_found' || !loaded.data) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }
  if (loaded.error === 'failed') {
    return res.status(500).json({ ok: false, error: 'Failed to load hackathon' });
  }

  const supabase = createAdminClient();
  const [{ data: statements }, { count: teamCount }] = await Promise.all([
    supabase
      .from('hackathon_problem_statements')
      .select('*')
      .eq('hackathon_id', loaded.data.id)
      .order('created_at', { ascending: true }),
    supabase
      .from('hackathon_teams')
      .select('id', { count: 'exact', head: true })
      .eq('hackathon_id', loaded.data.id)
      .eq('status', 'registered'),
  ]);

  return res.json({
    ok: true,
    hackathon: loaded.data,
    problem_statements: statements || [],
    team_count: teamCount || 0,
  });
});

router.post('/', async (req: AuthedRequest, res: Response) => {
  const parsed = hackathonSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: parsed.error.issues[0].message });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;
  const collegeToAssign = isGlobalAdmin ? (parsed.data.college || userCollege) : userCollege;
  await ensureCollegeExists(collegeToAssign);

  const supabase = createAdminClient();
  const payload = normalizeHackathonPayload(parsed.data, collegeToAssign, req.user?.id);
  const { data, error } = await supabase.from('hackathons').insert([payload]).select().single();

  if (error) {
    if (isMissingTable(error)) {
      return res.status(503).json({
        ok: false,
        error: 'Hackathon tables are not set up yet. Run migration 20261030000000_create_hackathons.sql in Supabase.',
      });
    }
    if (error.code === '23505') {
      return res.status(409).json({ ok: false, error: 'That slug is already used. Choose another URL slug.' });
    }
    console.error('Create hackathon error:', error);
    return res.status(500).json({ ok: false, error: 'Failed to create hackathon' });
  }

  if (data) {
    await upsertAzure('hackathons', data);
  }
  appCache.invalidateTags(['hackathons']);
  return res.status(201).json({ ok: true, hackathon: data });
});

router.put('/:id', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid hackathon id' });
  }
  const parsed = hackathonSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: parsed.error.issues[0].message });
  }

  const loaded = await loadHackathonForStaff(req, parsedId.data);
  if (loaded.error === 'forbidden') {
    return res.status(403).json({ ok: false, error: 'You can only edit hackathons for your campus.' });
  }
  if (!loaded.data) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const isGlobalAdmin = req.profile?.role === 'admin';
  const userCollege = req.profile?.college || DEFAULT_COLLEGE;
  const collegeToAssign = isGlobalAdmin ? (parsed.data.college || loaded.data.college) : userCollege;
  await ensureCollegeExists(collegeToAssign);

  const supabase = createAdminClient();
  const payload = normalizeHackathonPayload(parsed.data, collegeToAssign);
  const { data, error } = await supabase
    .from('hackathons')
    .update(payload)
    .eq('id', parsedId.data)
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      return res.status(409).json({ ok: false, error: 'That slug is already used. Choose another URL slug.' });
    }
    console.error('Update hackathon error:', error);
    return res.status(500).json({ ok: false, error: 'Failed to update hackathon' });
  }

  if (data) {
    await upsertAzure('hackathons', data);
  }
  appCache.invalidateTags(['hackathons']);
  return res.json({ ok: true, hackathon: data });
});

router.delete('/:id', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid hackathon id' });
  }

  const loaded = await loadHackathonForStaff(req, parsedId.data);
  if (loaded.error === 'forbidden') {
    return res.status(403).json({ ok: false, error: 'You can only delete hackathons for your campus.' });
  }
  if (!loaded.data) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const supabase = createAdminClient();
  const { error } = await supabase.from('hackathons').delete().eq('id', parsedId.data);
  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to delete hackathon' });
  }

  await deleteAzure('hackathons', parsedId.data);
  appCache.invalidateTags(['hackathons']);
  return res.json({ ok: true });
});

router.get('/:id/teams', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid hackathon id' });
  }

  const loaded = await loadHackathonForStaff(req, parsedId.data);
  if (loaded.error === 'forbidden') {
    return res.status(403).json({ ok: false, error: 'You can only view teams for your campus.' });
  }
  if (!loaded.data) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const supabase = createAdminClient();
  const { data: teams, error } = await supabase
    .from('hackathon_teams')
    .select('*')
    .eq('hackathon_id', parsedId.data)
    .order('created_at', { ascending: false });

  if (error) {
    if (isMissingTable(error)) {
      return res.json({ ok: true, teams: [] });
    }
    return res.status(500).json({ ok: false, error: 'Failed to load teams' });
  }

  const teamIds = (teams || []).map((t) => t.id);
  let members: any[] = [];
  if (teamIds.length > 0) {
    const { data: memberRows } = await supabase
      .from('hackathon_team_members')
      .select('*')
      .in('team_id', teamIds)
      .order('joined_at', { ascending: true });
    members = memberRows || [];
  }

  const teamsWithMembers = (teams || []).map((team) => ({
    ...team,
    members: members.filter((m) => m.team_id === team.id),
  }));

  return res.json({ ok: true, teams: teamsWithMembers });
});

router.patch('/:id/team-members/:memberId/attendance', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  const parsedMemberId = idSchema.safeParse(req.params.memberId);
  const attendanceStatus = z.enum(['registered', 'attended', 'absent']).safeParse(req.body.attendance_status);
  if (!parsedId.success || !parsedMemberId.success || !attendanceStatus.success) {
    return res.status(400).json({ ok: false, error: 'Invalid hackathon attendance update.' });
  }

  const loaded = await loadHackathonForStaff(req, parsedId.data);
  if (loaded.error === 'forbidden') {
    return res.status(403).json({ ok: false, error: 'You can only manage attendance for your campus.' });
  }
  if (!loaded.data) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const supabase = createAdminClient();
  const { data: updatedMember, error } = await supabase
    .from('hackathon_team_members')
    .update({ attendance_status: attendanceStatus.data })
    .eq('id', parsedMemberId.data)
    .eq('hackathon_id', parsedId.data)
    .select('id')
    .maybeSingle();
  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to update hackathon attendance.' });
  }
  if (!updatedMember) {
    return res.status(404).json({ ok: false, error: 'Hackathon participant not found.' });
  }
  return res.json({ ok: true });
});

router.delete('/:id/teams/:teamId', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  const parsedTeam = idSchema.safeParse(req.params.teamId);
  if (!parsedId.success || !parsedTeam.success) {
    return res.status(400).json({ ok: false, error: 'Invalid id' });
  }

  const loaded = await loadHackathonForStaff(req, parsedId.data);
  if (loaded.error === 'forbidden') {
    return res.status(403).json({ ok: false, error: 'You can only manage teams for your campus.' });
  }
  if (!loaded.data) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const supabase = createAdminClient();
  const { error } = await supabase
    .from('hackathon_teams')
    .delete()
    .eq('id', parsedTeam.data)
    .eq('hackathon_id', parsedId.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to remove team' });
  }
  appCache.invalidateTags(['hackathons']);
  return res.json({ ok: true });
});

router.post('/:id/problem-statements', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid hackathon id' });
  }
  const parsed = hackathonProblemStatementSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: parsed.error.issues[0].message });
  }

  const loaded = await loadHackathonForStaff(req, parsedId.data);
  if (loaded.error === 'forbidden') {
    return res.status(403).json({ ok: false, error: 'You can only upload problem statements for your campus.' });
  }
  if (!loaded.data) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('hackathon_problem_statements')
    .insert([
      {
        hackathon_id: parsedId.data,
        title: parsed.data.title.trim(),
        description: emptyToNull(parsed.data.description),
        file_url: emptyToNull(parsed.data.file_url),
        track: emptyToNull(parsed.data.track),
        created_by: req.user?.id || null,
      },
    ])
    .select()
    .single();

  if (error) {
    console.error('Create problem statement error:', error);
    return res.status(500).json({ ok: false, error: 'Failed to save problem statement' });
  }

  if (data) {
    await upsertAzure('hackathon_problem_statements', data);
  }
  appCache.invalidateTags(['hackathons']);
  return res.status(201).json({ ok: true, problem_statement: data });
});

router.delete('/:id/problem-statements/:psId', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  const parsedPs = idSchema.safeParse(req.params.psId);
  if (!parsedId.success || !parsedPs.success) {
    return res.status(400).json({ ok: false, error: 'Invalid id' });
  }

  const loaded = await loadHackathonForStaff(req, parsedId.data);
  if (loaded.error === 'forbidden') {
    return res.status(403).json({ ok: false, error: 'You can only manage problem statements for your campus.' });
  }
  if (!loaded.data) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const supabase = createAdminClient();
  const { error } = await supabase
    .from('hackathon_problem_statements')
    .delete()
    .eq('id', parsedPs.data)
    .eq('hackathon_id', parsedId.data);

  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to delete problem statement' });
  }

  await deleteAzure('hackathon_problem_statements', parsedPs.data);
  appCache.invalidateTags(['hackathons']);
  return res.json({ ok: true });
});

// Get all submissions for staff review
router.get('/:id/submissions', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid id' });
  }

  const loaded = await loadHackathonForStaff(req, parsedId.data);
  if (loaded.error === 'forbidden') {
    return res.status(403).json({ ok: false, error: 'Forbidden' });
  }
  if (!loaded.data) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const hackathon = loaded.data;
  const supabase = createAdminClient();

  const { data: subs, error } = await (supabase.from('hackathon_submissions' as any) as any)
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

  if (error && !isMissingTable(error)) {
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

// Run AI ATS Evaluation for a hackathon
router.post('/:id/evaluate', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid id' });
  }

  const loaded = await loadHackathonForStaff(req, parsedId.data);
  if (loaded.error === 'forbidden') {
    return res.status(403).json({ ok: false, error: 'Forbidden' });
  }
  if (!loaded.data) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const hackathon = loaded.data;
  const supabase = createAdminClient();

  // Load submissions for this hackathon
  const { data: subs, error: submissionsErr } = await (supabase.from('hackathon_submissions' as any) as any)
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
      hackathon_teams (id, name),
      hackathon_problem_statements (id, title, track)
    `)
    .eq('hackathon_id', hackathon.id);

  if (submissionsErr && !isMissingTable(submissionsErr)) {
    return res.status(500).json({ ok: false, error: 'Failed to load submissions for evaluation' });
  }
  if (isMissingTable(submissionsErr)) {
    return res.status(503).json({
      ok: false,
      error: 'Hackathon submissions are not available. Apply the latest Supabase migrations first.',
    });
  }

  const formattedSubmissions = (subs || []).map((s: any) => ({
    id: s.id,
    project_title: s.project_title,
    project_description: s.project_description,
    team_name: s.hackathon_teams?.name || 'Team',
    document_url: s.document_url,
    document_filename: s.document_filename,
    github_url: s.github_url,
    demo_url: s.demo_url,
    video_url: s.video_url,
    tech_stack: s.tech_stack || [],
    track: s.hackathon_problem_statements?.track || null,
  }));

  try {
    const evalResult = await evaluateHackathonSubmissions(
      hackathon.id,
      hackathon.slug,
      formattedSubmissions
    );

    // Save evaluation record to DB
    const { error: evalSaveErr } = await (supabase.from('hackathon_evaluations' as any) as any).insert([
      {
        hackathon_id: hackathon.id,
        job_id: evalResult.job_id,
        status: evalResult.status,
        total_submissions: evalResult.total,
        report_url: evalResult.report_url || null,
        report_filename: evalResult.report_filename || null,
        results: evalResult.results,
      },
    ]);

    if (evalSaveErr) {
      console.warn('[ATS] Could not save evaluation row to DB:', evalSaveErr.message);
      if (isMissingTable(evalSaveErr)) {
        return res.status(503).json({
          ok: false,
          error: 'Evaluation completed but could not be saved. Apply the latest Supabase migrations first.',
        });
      }
      return res.status(500).json({
        ok: false,
        error: 'Evaluation completed but could not be saved to evaluation history.',
      });
    }

    return res.json({
      ok: true,
      evaluation: {
        job_id: evalResult.job_id,
        status: evalResult.status,
        total: evalResult.total,
        done: evalResult.done,
        source: evalResult.source,
        report_url: evalResult.report_url,
        results: evalResult.results,
      },
    });
  } catch (err: any) {
    console.error('[ATS] Evaluation error:', err.message);
    return res.status(500).json({ ok: false, error: err.message || 'Evaluation failed' });
  }
});

// Get latest evaluation results
router.get('/:id/evaluation', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid id' });
  }

  const loaded = await loadHackathonForStaff(req, parsedId.data);
  if (loaded.error === 'forbidden') {
    return res.status(403).json({ ok: false, error: 'Forbidden' });
  }
  if (!loaded.data) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const supabase = createAdminClient();
  const { data: evalRecord, error } = await (supabase.from('hackathon_evaluations' as any) as any)
    .select('*')
    .eq('hackathon_id', loaded.data.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error && !isMissingTable(error)) {
    return res.status(500).json({ ok: false, error: 'Failed to load evaluation' });
  }
  if (isMissingTable(error)) {
    return res.status(503).json({
      ok: false,
      error: 'Evaluation history is not available. Apply the latest Supabase migrations first.',
    });
  }

  return res.json({ ok: true, evaluation: evalRecord || null });
});

// Stream Excel report file to admin
router.get('/:id/evaluation/report', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid id' });
  }

  const loaded = await loadHackathonForStaff(req, parsedId.data);
  if (loaded.error === 'forbidden') {
    return res.status(403).json({ ok: false, error: 'Forbidden' });
  }
  if (!loaded.data) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const hackathon = loaded.data;
  const supabase = createAdminClient();

  const { data: evalRecord, error: evalErr } = await (supabase.from('hackathon_evaluations' as any) as any)
    .select('*')
    .eq('hackathon_id', hackathon.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (evalErr && !isMissingTable(evalErr)) {
    return res.status(500).json({ ok: false, error: 'Failed to load evaluation report' });
  }
  if (isMissingTable(evalErr)) {
    return res.status(503).json({
      ok: false,
      error: 'Evaluation history is not available. Apply the latest Supabase migrations first.',
    });
  }

  if (evalRecord?.report_url) {
    return res.redirect(evalRecord.report_url);
  }

  const results = evalRecord?.results || [];
  const buffer = await buildExcelReport(hackathon.title, results);

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="evaluation_${hackathon.slug}.xlsx"`
  );
  return res.send(buffer);
});

const hackathonBroadcastSchema = z.object({
  subject: z.string().min(3, 'Subject must be at least 3 characters').max(200),
  message: z.string().min(5, 'Message must be at least 5 characters').max(10000),
  actionUrl: z.string().url('Invalid action URL').optional().or(z.literal('')),
  actionText: z.string().max(50).optional().or(z.literal('')),
});

async function getHackathonOrganizerEmails(supabase: any, college?: string | null): Promise<string[]> {
  try {
    const { data: orgs } = await supabase
      .from('profiles')
      .select('email, role, college')
      .in('role', ['admin', 'organizer']);

    const normCollege = (college || '').trim().toUpperCase();
    const matched = (orgs || []).filter((p: any) => {
      if (!p.email) return false;
      if (p.role === 'admin') return true;
      if (!normCollege || normCollege === 'ALL') return true;
      return (p.college || '').trim().toUpperCase() === normCollege;
    });

    const list = matched.map((p: any) => p.email.trim().toLowerCase());
    const adminEmail = getAdminEmail();
    if (adminEmail && adminEmail.includes('@')) {
      list.push(adminEmail.trim().toLowerCase());
    }
    return Array.from(new Set(list));
  } catch (err) {
    console.warn('[Hackathon Broadcast] Failed to fetch organizers:', err);
    const adminEmail = getAdminEmail();
    return adminEmail ? [adminEmail.trim().toLowerCase()] : [];
  }
}

async function getHackathonLeaders(supabase: any, hackathonId: string) {
  // Query registered teams
  const { data: teams } = await (supabase.from('hackathon_teams' as any) as any)
    .select('id, name, leader_id, status')
    .eq('hackathon_id', hackathonId)
    .eq('status', 'registered');

  if (!teams || teams.length === 0) {
    return { teams: [], leaders: [] };
  }

  const teamIds = teams.map((t: any) => t.id);
  const teamMap = new Map(teams.map((t: any) => [t.id, t.name]));

  // Query members where role = 'leader'
  const { data: members } = await (supabase.from('hackathon_team_members' as any) as any)
    .select('id, team_id, email, full_name, role')
    .eq('hackathon_id', hackathonId)
    .eq('role', 'leader')
    .in('team_id', teamIds);

  const leaders = (members || []).map((m: any) => ({
    id: m.id,
    team_id: m.team_id,
    team_name: teamMap.get(m.team_id) || 'Team',
    email: m.email,
    full_name: m.full_name,
    role: 'leader',
  }));

  // Safeguard: Check if any registered team leader is not in hackathon_team_members
  const coveredTeamIds = new Set(leaders.map((l: any) => l.team_id));
  const missingTeams = teams.filter((t: any) => !coveredTeamIds.has(t.id));
  if (missingTeams.length > 0) {
    const missingLeaderIds = missingTeams.map((t: any) => t.leader_id).filter(Boolean);
    if (missingLeaderIds.length > 0) {
      const { data: profs } = await supabase
        .from('profiles')
        .select('id, email, full_name')
        .in('id', missingLeaderIds);
      const profMap = new Map((profs || []).map((p: any) => [p.id, p]));
      for (const mt of missingTeams) {
        const p: any = profMap.get(mt.leader_id);
        if (p && p.email) {
          leaders.push({
            id: p.id,
            team_id: mt.id,
            team_name: mt.name,
            email: p.email,
            full_name: p.full_name || 'Team Leader',
            role: 'leader',
          });
        }
      }
    }
  }

  return { teams, leaders };
}

// GET /:id/broadcast-recipients
// Returns registered student leaders (TO) and organizers (CC)
router.get('/:id/broadcast-recipients', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid id' });
  }

  const loaded = await loadHackathonForStaff(req, parsedId.data);
  if (loaded.error === 'forbidden') {
    return res.status(403).json({ ok: false, error: 'Forbidden' });
  }
  if (!loaded.data) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const hackathon = loaded.data;
  const supabase = createAdminClient();

  const { teams, leaders } = await getHackathonLeaders(supabase, hackathon.id);
  const leaderEmails = Array.from(
    new Set(leaders.map((l: any) => l.email?.trim().toLowerCase()).filter(Boolean))
  ) as string[];

  const organizerEmails = await getHackathonOrganizerEmails(supabase, hackathon.college);

  return res.json({
    ok: true,
    hackathonTitle: hackathon.title,
    hackathonCollege: hackathon.college,
    registeredTeamsCount: teams.length,
    toCount: leaderEmails.length,
    ccCount: organizerEmails.length,
    toRecipients: leaderEmails,
    ccRecipients: organizerEmails,
    leaders,
  });
});

// POST /:id/broadcast
// Sends broadcast email: TO = student leaders ONLY, CC = organizers
router.post('/:id/broadcast', async (req: AuthedRequest, res: Response) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ ok: false, error: 'Invalid id' });
  }

  const loaded = await loadHackathonForStaff(req, parsedId.data);
  if (loaded.error === 'forbidden') {
    return res.status(403).json({ ok: false, error: 'Forbidden' });
  }
  if (!loaded.data) {
    return res.status(404).json({ ok: false, error: 'Hackathon not found' });
  }

  const parsedBody = hackathonBroadcastSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({ ok: false, error: parsedBody.error.issues[0].message });
  }

  const hackathon = loaded.data;
  const supabase = createAdminClient();

  const { leaders } = await getHackathonLeaders(supabase, hackathon.id);
  const leaderEmails = Array.from(
    new Set(leaders.map((l: any) => l.email?.trim().toLowerCase()).filter(Boolean))
  ) as string[];

  if (leaderEmails.length === 0) {
    return res.status(400).json({
      ok: false,
      error: 'No registered team leaders found for this hackathon to receive emails.',
    });
  }

  const organizerEmails = await getHackathonOrganizerEmails(supabase, hackathon.college);

  const emailResult = await sendAppEmail({
    to: leaderEmails, // ONLY student leaders in TO
    cc: organizerEmails.length > 0 ? organizerEmails : undefined, // ALL organizers in CC
    subject: `[${hackathon.title}] ${parsedBody.data.subject}`,
    react: React.createElement(BroadcastEmail, {
      badgeTitle: 'Hackathon Leader Update',
      title: parsedBody.data.subject,
      recipientTypeLabel: 'Team Leader',
      message: parsedBody.data.message,
      actionUrl: parsedBody.data.actionUrl || undefined,
      actionText: parsedBody.data.actionText || 'View Hackathon',
      college: hackathon.college || undefined,
    }),
    plainText: `${parsedBody.data.subject}\n\n${parsedBody.data.message}${
      parsedBody.data.actionUrl ? `\n\nLink: ${parsedBody.data.actionUrl}` : ''
    }`,
  });

  return res.json({
    ok: true,
    success: emailResult.success,
    toCount: leaderEmails.length,
    ccCount: organizerEmails.length,
    toRecipients: leaderEmails,
    ccRecipients: organizerEmails,
  });
});

export { router as adminHackathonsRouter };
