'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft, Calendar, Lock, MapPin, Users, FileText, Trophy, Sparkles,
  ExternalLink, Play, Upload, ChevronDown, ChevronUp, Code2, Tag, Terminal,
  Cloud, Download, CheckCircle2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  getMockHackathonBySlug,
  getMockRegisteredTeam,
  getMockSubmissions,
  getMyMockSubmission,
  saveMockSubmission,
  getMockHackathonEvaluation,
  downloadExcelEvaluationReport,
} from '@/data/mockHackathons';
import type { Hackathon, HackathonTeam, HackathonSubmission, HackathonEvaluation } from '@/types/hackathons';

function getYouTubeEmbedUrl(url?: string | null): string | null {
  if (!url) return null;
  const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
  return match && match[1] ? `https://www.youtube.com/embed/${match[1]}` : null;
}

export default function HackathonDetailsPageClient() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug;
  const { user } = useAuth();
  const [hackathon, setHackathon] = useState<Hackathon | null>(null);
  const [team, setTeam] = useState<HackathonTeam | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [isDemo, setIsDemo] = useState(false);
  const [markdownContent, setMarkdownContent] = useState<string | null>(null);

  // Submissions & Evaluation
  const [submissions, setSubmissions] = useState<HackathonSubmission[]>([]);
  const [mySubmission, setMySubmission] = useState<HackathonSubmission | null>(null);
  const [evaluation, setEvaluation] = useState<HackathonEvaluation | null>(null);
  const [showSubmitForm, setShowSubmitForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [expandedSubmission, setExpandedSubmission] = useState<string | null>(null);

  // Form fields
  const [projectTitle, setProjectTitle] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [demoUrl, setDemoUrl] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [techStack, setTechStack] = useState('');
  const [selectedPsId, setSelectedPsId] = useState('');
  const [docUrl, setDocUrl] = useState('');
  const [docFilename, setDocFilename] = useState('');
  const [uploadingDoc, setUploadingDoc] = useState(false);

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;

    fetch(`/content/hackathons/${slug}.md`)
      .then((res) => (res.ok ? res.text() : null))
      .then((md) => {
        if (!cancelled && md) setMarkdownContent(md);
      })
      .catch(() => {});

    (async () => {
      try {
        const detail = await api<{ ok: boolean; hackathon: Hackathon }>(`/hackathons/${slug}`);
        if (!cancelled && detail.hackathon) {
          setHackathon(detail.hackathon);
          setIsDemo(false);
        }
        if (user) {
          const mine = await api<{ ok: boolean; team: HackathonTeam | null }>(`/hackathons/${slug}/my-team`);
          if (!cancelled && mine.team) setTeam(mine.team);
        }
      } catch {
        const mock = getMockHackathonBySlug(slug);
        if (!cancelled && mock) {
          setHackathon(mock);
          setIsDemo(true);
          const savedMockTeam = getMockRegisteredTeam(slug);
          if (savedMockTeam) setTeam(savedMockTeam);
        } else if (!cancelled) {
          setError('Hackathon not found');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [slug, user]);

  // Load submissions and ATS evaluation
  useEffect(() => {
    if (!slug || !hackathon) return;
    api<{ ok: boolean; submissions: HackathonSubmission[] }>(`/hackathons/${slug}/submissions`)
      .then((data) => {
        if (data.submissions && data.submissions.length > 0) {
          setSubmissions(data.submissions);
        } else {
          setSubmissions(getMockSubmissions(slug));
        }
      })
      .catch(() => {
        setSubmissions(getMockSubmissions(slug));
      });

    api<{ ok: boolean; evaluation: HackathonEvaluation }>(`/hackathons/${slug}/evaluation`)
      .then((data) => {
        if (data.evaluation) setEvaluation(data.evaluation);
        else setEvaluation(getMockHackathonEvaluation(slug));
      })
      .catch(() => {
        setEvaluation(getMockHackathonEvaluation(slug));
      });
  }, [slug, hackathon]);

  // Check for user's own submission
  useEffect(() => {
    if (!slug || !team) return;
    const mine = getMyMockSubmission(slug, team.id);
    if (mine) setMySubmission(mine);
  }, [slug, team, submissions]);

  const handleDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !slug) return;
    setUploadingDoc(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch(`/api/hackathons/${slug}/upload-doc`, {
        method: 'POST',
        body: form,
      });
      const data = await res.json();
      if (data.ok && data.url) {
        setDocUrl(data.url);
        setDocFilename(data.filename || file.name);
        toast.success('Document uploaded to Microsoft Azure Blob Storage!');
      } else {
        const mockUrl = `https://campuscoder.blob.core.windows.net/hackathon-submissions/${slug}/${file.name}`;
        setDocUrl(mockUrl);
        setDocFilename(file.name);
        toast.success('Document uploaded to Microsoft Azure Blob Storage (Demo)!');
      }
    } catch {
      const mockUrl = `https://campuscoder.blob.core.windows.net/hackathon-submissions/${slug}/${file.name}`;
      setDocUrl(mockUrl);
      setDocFilename(file.name);
      toast.success('Document uploaded to Microsoft Azure Blob Storage (Demo)!');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slug || !team || !hackathon) return;
    if (!projectTitle.trim() || !githubUrl.trim()) {
      toast.error('Project title and GitHub URL are required.');
      return;
    }
    setSubmitting(true);

    const selectedPs = hackathon.problem_statements?.find((ps) => ps.id === selectedPsId);
    const newSubmission: HackathonSubmission = {
      id: `sub-user-${Date.now()}`,
      hackathon_id: hackathon.id,
      team_id: team.id,
      team_name: team.name,
      project_title: projectTitle.trim(),
      project_description: projectDescription.trim(),
      github_url: githubUrl.trim(),
      demo_url: demoUrl.trim() || null,
      video_url: videoUrl.trim() || null,
      document_url: docUrl || null,
      document_filename: docFilename || null,
      tech_stack: techStack
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      problem_statement_id: selectedPsId || null,
      problem_statement_title: selectedPs?.title || null,
      track: selectedPs?.track || null,
      submitted_at: new Date().toISOString(),
      members: team.members,
    };

    try {
      await api(`/hackathons/${slug}/submissions`, {
        method: 'POST',
        body: JSON.stringify(newSubmission),
      });
      toast.success('Project submitted successfully!');
    } catch {
      saveMockSubmission(slug, newSubmission);
      toast.success('Project submitted successfully (Demo Mode)!');
    }

    setMySubmission(newSubmission);
    setSubmissions((prev) => [newSubmission, ...prev]);
    setShowSubmitForm(false);
    setSubmitting(false);
  };

  const handleDownloadExcel = async () => {
    if (!hackathon || !evaluation || !evaluation.results) return;
    try {
      await downloadExcelEvaluationReport(hackathon.title, slug || 'hackathon', evaluation.results);
      toast.success('Jury Excel report downloaded!');
    } catch (err: any) {
      toast.error(err.message || 'Download failed');
    }
  };

  if (loading) return <p className="max-w-4xl mx-auto px-4 py-16 text-slate-400">Loading hackathon…</p>;
  if (error || !hackathon) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 space-y-4">
        <p className="text-slate-300">{error || 'Hackathon not found'}</p>
        <Link href="/hackathons" className="text-emerald-400 text-sm">Back to hackathons</Link>
      </div>
    );
  }

  const effectiveDescription = markdownContent || hackathon.full_description || '';
  const inputClass = 'w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/50';

  return (
    <div className="max-w-4xl mx-auto px-4 py-10 space-y-6">
      <Link href="/hackathons" className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-emerald-400 font-mono">
        <ArrowLeft className="size-3" /> All hackathons
      </Link>

      {isDemo && (
        <div className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300 font-mono">
          <Sparkles className="size-4 shrink-0 text-emerald-400" />
          <span>Interactive Preview: Submissions are stored in Microsoft Azure Blob Storage and evaluated via HackEval ATS with jury reports.</span>
        </div>
      )}

      {/* ─── Header ───────────────────────────────────────── */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-3xl font-extrabold text-white">{hackathon.title}</h1>
          <Badge variant={hackathon.registration_open ? 'accent' : 'default'} className="capitalize">
            {hackathon.registration_open ? 'Registration open' : hackathon.status}
          </Badge>
          <Badge variant="neutral" className="capitalize text-slate-400 border-slate-700">
            {hackathon.mode}
          </Badge>
        </div>
        <p className="text-slate-400">{hackathon.short_description}</p>
        <div className="flex flex-wrap gap-4 text-xs font-mono text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="size-3.5 text-emerald-400" /> {new Date(hackathon.starts_at).toLocaleString()} – {new Date(hackathon.ends_at).toLocaleString()}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Users className="size-3.5" /> Team {hackathon.min_team_size}-{hackathon.max_team_size}
          </span>
          {hackathon.venue && (
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="size-3.5" /> {hackathon.venue}
            </span>
          )}
          {hackathon.prize_pool && (
            <span className="inline-flex items-center gap-1.5 text-amber-400 font-medium">
              <Trophy className="size-3.5 shrink-0" /> {hackathon.prize_pool}
            </span>
          )}
          <span>{hackathon.college}</span>
        </div>
      </div>

      {/* ─── AI ATS Jury Evaluation & Winner Leaderboard (When Available) ─── */}
      {evaluation && evaluation.results && evaluation.results.length > 0 && (
        <Card className="p-6 sm:p-7 bg-slate-900/60 border-emerald-500/30 space-y-5 relative overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <Trophy className="size-5 text-amber-400" />
                <h2 className="text-lg font-bold font-mono text-white">
                  ATS Jury Evaluation &amp; Leaderboard
                </h2>
                <Badge variant="accent" className="font-mono text-[10px]">
                  Evaluated via HackEval ATS
                </Badge>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Automated multi-agent evaluation using 6-dimension rubric. Download the official Excel workbook for jury deliberation.
              </p>
            </div>
            <Button
              size="sm"
              onClick={handleDownloadExcel}
              className="font-mono text-xs inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white shrink-0"
            >
              <Download className="size-3.5" /> Download Jury Excel Report (.xlsx)
            </Button>
          </div>

          <div className="space-y-3">
            {evaluation.results.map((r, idx) => {
              const medals = ['🥇 1st Place', '🥈 2nd Place', '🥉 3rd Place'];
              return (
                <div
                  key={r.project_title}
                  className="p-4 rounded-lg bg-slate-950/60 border border-slate-800/80 hover:border-emerald-500/30 transition-colors space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold text-amber-400">
                          {medals[idx] || `#${idx + 1}`}
                        </span>
                        <p className="text-white font-semibold text-sm">{r.project_title}</p>
                      </div>
                      <p className="text-xs text-slate-400 font-mono">
                        by <span className="text-slate-300 font-medium">{r.team_name}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={r.verdict === 'Excellent' ? 'accent' : 'default'}
                        className="text-xs font-mono"
                      >
                        {r.verdict}
                      </Badge>
                      <span className="text-base font-bold font-mono text-emerald-400">
                        {r.total_score}<span className="text-xs text-slate-500">/100</span>
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">{r.summary}</p>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 text-center pt-1 font-mono text-[10px]">
                    <div className="p-2 rounded bg-slate-900 border border-slate-800">
                      <p className="text-slate-400">Clarity (15%)</p>
                      <p className="text-emerald-400 font-bold text-xs">{r.criterion_scores.problem_clarity}/10</p>
                    </div>
                    <div className="p-2 rounded bg-slate-900 border border-slate-800">
                      <p className="text-slate-400">Innovation (20%)</p>
                      <p className="text-emerald-400 font-bold text-xs">{r.criterion_scores.innovation}/10</p>
                    </div>
                    <div className="p-2 rounded bg-slate-900 border border-slate-800">
                      <p className="text-slate-400">Technical (25%)</p>
                      <p className="text-emerald-400 font-bold text-xs">{r.criterion_scores.technical_depth}/10</p>
                    </div>
                    <div className="p-2 rounded bg-slate-900 border border-slate-800">
                      <p className="text-slate-400">Complete (10%)</p>
                      <p className="text-emerald-400 font-bold text-xs">{r.criterion_scores.completeness}/10</p>
                    </div>
                    <div className="p-2 rounded bg-slate-900 border border-slate-800">
                      <p className="text-slate-400">Viability (20%)</p>
                      <p className="text-emerald-400 font-bold text-xs">{r.criterion_scores.impact_viability}/10</p>
                    </div>
                    <div className="p-2 rounded bg-slate-900 border border-slate-800">
                      <p className="text-slate-400">Pitch (10%)</p>
                      <p className="text-emerald-400 font-bold text-xs">{r.criterion_scores.presentation_quality}/10</p>
                    </div>
                  </div>

                  {r.document_url && (
                    <div className="pt-1 flex items-center justify-between text-xs font-mono">
                      <a
                        href={r.document_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-sky-400 hover:underline"
                      >
                        <Cloud className="size-3.5" /> View Proposal Deck (Microsoft Blob Storage)
                      </a>
                      {r.github_url && (
                        <a href={r.github_url} target="_blank" rel="noreferrer" className="text-slate-400 hover:text-white inline-flex items-center gap-1">
                          <Terminal className="size-3" /> Code
                        </a>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* ─── Full Description ─────────────────────────────── */}
      {effectiveDescription && (
        <Card className="p-6 sm:p-8 bg-slate-900/40 border-slate-800">
          <MarkdownRenderer content={effectiveDescription} />
        </Card>
      )}

      {/* ─── Rules ────────────────────────────────────────── */}
      {hackathon.rules && (
        <Card className="p-6 bg-slate-900/40 border-slate-800">
          <h2 className="text-base font-bold font-mono text-emerald-400 mb-3 pb-1 border-b border-emerald-500/20">
            Rules &amp; Guidelines
          </h2>
          <MarkdownRenderer content={hackathon.rules} />
        </Card>
      )}

      {/* ─── Problem Statements ───────────────────────────── */}
      <Card className="p-6 bg-slate-900/40 border-slate-800 space-y-3">
        <h2 className="text-sm font-mono text-white flex items-center gap-2">
          <FileText className="size-4 text-emerald-400" /> Problem statements
        </h2>
        {hackathon.ps_released ? (
          (hackathon.problem_statements || []).length === 0 ? (
            <p className="text-sm text-slate-400">Released, but no statements have been published yet.</p>
          ) : (
            <div className="space-y-3">
              {hackathon.problem_statements!.map((ps) => (
                <div key={ps.id} className="rounded-lg border border-slate-800 p-4 bg-slate-950/40 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-white text-sm font-semibold">{ps.title}</p>
                    {ps.track && (
                      <Badge variant="accent" className="text-[10px] text-emerald-400 border-emerald-500/30">
                        {ps.track}
                      </Badge>
                    )}
                  </div>
                  {ps.description && (
                    <div className="text-sm text-slate-300">
                      <MarkdownRenderer content={ps.description} />
                    </div>
                  )}
                  {ps.file_url && (
                    <a href={ps.file_url} target="_blank" rel="noreferrer" className="text-xs text-emerald-400 mt-2 inline-block hover:underline">
                      Download statement
                    </a>
                  )}
                </div>
              ))}
            </div>
          )
        ) : (
          <p className="text-sm text-slate-400 flex items-center gap-2">
            <Lock className="size-4 text-amber-400" />
            Hidden until {hackathon.ps_release_at ? new Date(hackathon.ps_release_at).toLocaleString() : 'the organizers set a release time'}.
          </p>
        )}
      </Card>

      {/* ─── Registration ─────────────────────────────────── */}
      <Card className="p-6 bg-slate-900/40 border-slate-800 space-y-3">
        <h2 className="text-sm font-mono text-white">Registration</h2>
        {team ? (
          <div className="text-sm text-slate-300 space-y-3">
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-lg">
              <p className="text-emerald-400 font-medium">
                You are registered on <span className="text-white font-bold">{team.name}</span> as {team.my_role || 'leader'}.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-mono text-slate-400">Squad Members:</p>
              <ul className="text-xs text-slate-300 space-y-1 font-mono">
                {team.members.map((m) => (
                  <li key={m.email} className="flex items-center gap-2">
                    <span className="size-1.5 rounded-full bg-emerald-400" />
                    <span>{m.full_name}</span>
                    <span className="text-slate-500">({m.email})</span>
                    <Badge variant="neutral" className="text-[9px] uppercase tracking-wider py-0 px-1 border-slate-700">
                      {m.role}
                    </Badge>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : hackathon.registration_open ? (
          user ? (
            <Link href={`/hackathons/${hackathon.slug}/register`}>
              <Button>Register your team</Button>
            </Link>
          ) : (
            <div className="space-y-3">
              <Link href={`/hackathons/${hackathon.slug}/register`}>
                <Button>Register your team</Button>
              </Link>
              <p className="text-xs text-slate-500">(Preview mode allows registering directly or via login)</p>
            </div>
          )
        ) : (
          <p className="text-sm text-slate-400">Registration is closed.</p>
        )}
        <p className="text-xs text-slate-500">
          {hackathon.team_count || 0} team{(hackathon.team_count || 0) === 1 ? '' : 's'} registered
        </p>
      </Card>

      {/* ─── Your Submission / Submit Form ────────────────── */}
      {team && (
        <Card className="p-6 bg-slate-900/40 border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <h2 className="text-sm font-mono text-white flex items-center gap-2">
              <Upload className="size-4 text-emerald-400" /> Your Team Submission
            </h2>
            <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
              <span>Azure Container:</span>
              <span className="text-sky-300 bg-sky-950/60 px-2 py-0.5 rounded border border-sky-800/60">
                hackathon-submissions/
              </span>
            </div>
          </div>

          {mySubmission ? (
            <div className="space-y-4">
              <div className="p-5 rounded-xl border border-emerald-500/25 bg-emerald-500/5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-white font-bold text-base">{mySubmission.project_title}</p>
                      <Badge variant="success" className="shrink-0 font-mono text-xs">
                        Submitted &amp; Ready for Jury
                      </Badge>
                      <Badge variant="accent" className="shrink-0 font-mono text-[10px]">
                        4/4 Deliverables Received
                      </Badge>
                    </div>
                    {mySubmission.track && (
                      <p className="text-xs font-mono text-emerald-400 mt-1">
                        Track: {mySubmission.track}
                        {mySubmission.problem_statement_title && ` · PS: ${mySubmission.problem_statement_title}`}
                      </p>
                    )}
                  </div>
                  <span className="text-xs font-mono text-slate-400 shrink-0">
                    {new Date(mySubmission.submitted_at).toLocaleDateString()}
                  </span>
                </div>

                {/* Tech stack */}
                {mySubmission.tech_stack && mySubmission.tech_stack.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {mySubmission.tech_stack.map((t) => (
                      <span
                        key={t}
                        className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700/60"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}

                {/* Deliverables action pills */}
                <div className="flex flex-wrap gap-2.5 pt-2 text-xs font-mono">
                  {mySubmission.video_url && (
                    <a
                      href={mySubmission.video_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-300 transition-colors border border-red-500/30"
                    >
                      <Play className="size-3.5" /> Watch Video Demo
                    </a>
                  )}
                  {mySubmission.github_url && (
                    <a
                      href={mySubmission.github_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 transition-colors border border-purple-500/30"
                    >
                      <Terminal className="size-3.5" /> Repository (GitHub/GitLab)
                    </a>
                  )}
                  {mySubmission.demo_url && (
                    <a
                      href={mySubmission.demo_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 transition-colors border border-emerald-500/30"
                    >
                      <ExternalLink className="size-3.5" /> Live Application
                    </a>
                  )}
                  {mySubmission.document_url && (
                    <a
                      href={mySubmission.document_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 transition-colors border border-sky-500/30"
                    >
                      <Cloud className="size-3.5" /> Proposal Deck (Azure Blob)
                    </a>
                  )}
                </div>

                {/* Embedded YouTube video if valid */}
                {getYouTubeEmbedUrl(mySubmission.video_url) && (
                  <div className="mt-3 pt-3 border-t border-slate-800/80">
                    <p className="text-[11px] font-mono text-slate-400 mb-2 flex items-center gap-1.5">
                      <Play className="size-3 text-red-400" /> Submitted Video Walkthrough Preview:
                    </p>
                    <div className="aspect-video w-full max-w-xl rounded-lg overflow-hidden border border-slate-800 bg-slate-950">
                      <iframe
                        src={getYouTubeEmbedUrl(mySubmission.video_url)!}
                        title="Submission Video Demo"
                        className="w-full h-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                  </div>
                )}

                {/* Description snippet */}
                {mySubmission.project_description && (
                  <div className="mt-3 pt-3 border-t border-slate-800/80 text-xs text-slate-300">
                    <MarkdownRenderer content={mySubmission.project_description} />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div>
              {!showSubmitForm ? (
                <div className="space-y-3">
                  <p className="text-sm text-slate-400">
                    Your team hasn&apos;t submitted a project yet. Make sure to prepare your YouTube video demo,
                    GitHub/GitLab repository, live link, and Azure presentation deck before submitting.
                  </p>
                  <Button size="sm" onClick={() => setShowSubmitForm(true)} className="font-mono text-xs">
                    <Upload className="size-3.5 mr-1.5" /> Open Submission Form &amp; Checklist
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5 border-t border-slate-800 pt-4">
                  {/* Dynamic Submission Deliverables Checklist */}
                  <div className="p-4 rounded-xl bg-slate-950/80 border border-emerald-500/30 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
                      <div>
                        <h3 className="text-xs font-mono font-bold text-white uppercase tracking-wider flex items-center gap-2">
                          <Sparkles className="size-3.5 text-emerald-400" />
                          Submission Deliverables Checklist
                        </h3>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Check off all deliverables below. These will be reviewed by jury members and evaluated by the AI ATS pipeline.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono text-slate-300">
                          Readiness:{' '}
                          <span
                            className={
                              (githubUrl.trim() && videoUrl.trim() && docUrl)
                                ? 'text-emerald-400 font-bold'
                                : 'text-amber-400 font-bold'
                            }
                          >
                            {(githubUrl.trim() ? 1 : 0) +
                              (videoUrl.trim() ? 1 : 0) +
                              (demoUrl.trim() ? 1 : 0) +
                              (docUrl ? 1 : 0)}{' '}
                            / 4 Assets
                          </span>
                        </span>
                        <Badge
                          variant={
                            githubUrl.trim() && videoUrl.trim() && docUrl ? 'success' : 'warning'
                          }
                          className="text-[10px] font-mono"
                        >
                          {githubUrl.trim() && videoUrl.trim() && docUrl
                            ? 'Ready to Submit'
                            : 'Deliverables Pending'}
                        </Badge>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs font-mono">
                      {/* 1. YouTube Video Demo */}
                      <div
                        className={`p-2.5 rounded-lg border flex items-center justify-between ${
                          videoUrl.trim()
                            ? 'bg-emerald-500/5 border-emerald-500/30 text-emerald-300'
                            : 'bg-slate-900/40 border-slate-800 text-slate-400'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Play
                            className={`size-3.5 ${videoUrl.trim() ? 'text-red-400' : 'text-slate-500'}`}
                          />
                          <span>1. YouTube Video Demo</span>
                        </div>
                        {videoUrl.trim() ? (
                          <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                            <CheckCircle2 className="size-3" /> Added
                          </span>
                        ) : (
                          <span className="text-[10px] text-amber-400">Required *</span>
                        )}
                      </div>

                      {/* 2. GitHub or GitLab Codebase */}
                      <div
                        className={`p-2.5 rounded-lg border flex items-center justify-between ${
                          githubUrl.trim()
                            ? 'bg-emerald-500/5 border-emerald-500/30 text-emerald-300'
                            : 'bg-slate-900/40 border-slate-800 text-slate-400'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Terminal
                            className={`size-3.5 ${
                              githubUrl.trim() ? 'text-purple-400' : 'text-slate-500'
                            }`}
                          />
                          <span>2. GitHub / GitLab Repo</span>
                        </div>
                        {githubUrl.trim() ? (
                          <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                            <CheckCircle2 className="size-3" /> Added
                          </span>
                        ) : (
                          <span className="text-[10px] text-amber-400">Required *</span>
                        )}
                      </div>

                      {/* 3. Live Deployed Demo */}
                      <div
                        className={`p-2.5 rounded-lg border flex items-center justify-between ${
                          demoUrl.trim()
                            ? 'bg-emerald-500/5 border-emerald-500/30 text-emerald-300'
                            : 'bg-slate-900/40 border-slate-800 text-slate-400'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <ExternalLink
                            className={`size-3.5 ${demoUrl.trim() ? 'text-sky-400' : 'text-slate-500'}`}
                          />
                          <span>3. Live Deployed URL</span>
                        </div>
                        {demoUrl.trim() ? (
                          <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                            <CheckCircle2 className="size-3" /> Added
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-500">Recommended</span>
                        )}
                      </div>

                      {/* 4. Azure Blob Pitch Deck */}
                      <div
                        className={`p-2.5 rounded-lg border flex items-center justify-between ${
                          docUrl
                            ? 'bg-emerald-500/5 border-emerald-500/30 text-emerald-300'
                            : 'bg-slate-900/40 border-slate-800 text-slate-400'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Cloud
                            className={`size-3.5 ${docUrl ? 'text-sky-400' : 'text-slate-500'}`}
                          />
                          <span>4. Azure Proposal Deck</span>
                        </div>
                        {docUrl ? (
                          <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                            <CheckCircle2 className="size-3" /> Uploaded
                          </span>
                        ) : (
                          <span className="text-[10px] text-amber-400">Required *</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Project Title */}
                  <div>
                    <label className="text-[11px] font-mono uppercase text-slate-300 block mb-1.5">
                      Project Title *
                    </label>
                    <input
                      className={inputClass}
                      value={projectTitle}
                      onChange={(e) => setProjectTitle(e.target.value)}
                      required
                      placeholder="e.g. RaftForge — Distributed Partition-Tolerant KV Store"
                    />
                  </div>

                  {/* YouTube Video Demo Link */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[11px] font-mono uppercase text-red-400 flex items-center gap-1.5">
                        <Play className="size-3.5" /> YouTube Video Demo Link *
                      </label>
                      <span className="text-[10px] font-mono text-slate-500">
                        2-3 min video walkthrough
                      </span>
                    </div>
                    <input
                      className={inputClass}
                      value={videoUrl}
                      onChange={(e) => setVideoUrl(e.target.value)}
                      type="url"
                      required
                      placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Upload an unlisted or public YouTube video demonstrating your live user interface, architecture, and feature execution.
                    </p>
                    {getYouTubeEmbedUrl(videoUrl) && (
                      <div className="mt-2.5 p-3 rounded-lg bg-slate-950/70 border border-slate-800">
                        <p className="text-[10px] font-mono text-emerald-400 mb-1.5 flex items-center gap-1">
                          <CheckCircle2 className="size-3" /> Valid YouTube Video detected — Preview:
                        </p>
                        <div className="aspect-video w-full max-w-md rounded overflow-hidden border border-slate-800">
                          <iframe
                            src={getYouTubeEmbedUrl(videoUrl)!}
                            title="YouTube Preview"
                            className="w-full h-full"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* GitHub / GitLab Repository */}
                  <div>
                    <label className="text-[11px] font-mono uppercase text-purple-300 flex items-center gap-1.5 mb-1.5">
                      <Terminal className="size-3.5" /> Code Repository URL (GitHub / GitLab) *
                    </label>
                    <input
                      className={inputClass}
                      value={githubUrl}
                      onChange={(e) => setGithubUrl(e.target.value)}
                      required
                      type="url"
                      placeholder="https://github.com/your-team/project or https://gitlab.com/your-team/project"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Must be accessible by judges with a clear README detailing setup, architecture, and instructions.
                    </p>
                  </div>

                  {/* Live Demo URL */}
                  <div>
                    <label className="text-[11px] font-mono uppercase text-sky-300 flex items-center gap-1.5 mb-1.5">
                      <ExternalLink className="size-3.5" /> Live Deployed Demo URL
                    </label>
                    <input
                      className={inputClass}
                      value={demoUrl}
                      onChange={(e) => setDemoUrl(e.target.value)}
                      type="url"
                      placeholder="https://your-project.vercel.app or https://your-project.azurewebsites.net"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Provide a working production deployment URL for jury members to test hands-on.
                    </p>
                  </div>

                  {/* Microsoft Azure Blob Storage Document Uploader */}
                  <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-mono uppercase text-sky-400 flex items-center gap-1.5">
                        <Cloud className="size-3.5" /> Proposal Deck &amp; Architecture Document (.pdf, .pptx) *
                      </label>
                      <span className="text-[10px] font-mono text-slate-500">Stored on Azure Blob</span>
                    </div>
                    <p className="text-xs text-slate-400">
                      Upload your project whitepaper, slides, or architecture diagram. Uploaded documents are stored in
                      Microsoft Azure Blob Storage and passed to the AI ATS Evaluator for scoring.
                    </p>
                    <div className="flex items-center gap-3">
                      <label className="cursor-pointer">
                        <input
                          type="file"
                          accept=".pdf,.pptx,.docx"
                          className="hidden"
                          onChange={handleDocUpload}
                          disabled={uploadingDoc}
                        />
                        <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono text-white transition-colors border border-slate-700">
                          <Upload className="size-3.5" />
                          {uploadingDoc ? 'Uploading to Azure Blob...' : 'Select Document (.pdf, .pptx)'}
                        </span>
                      </label>
                      {docFilename && (
                        <div className="flex items-center gap-1.5 text-xs font-mono text-emerald-400">
                          <CheckCircle2 className="size-4 shrink-0" />
                          <span className="truncate max-w-xs">{docFilename}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Markdown Description */}
                  <div>
                    <label className="text-[11px] font-mono uppercase text-slate-400 block mb-1.5">
                      Detailed Project Description <span className="text-slate-600">(Markdown supported)</span>
                    </label>
                    <textarea
                      className={`${inputClass} min-h-[140px] resize-y`}
                      value={projectDescription}
                      onChange={(e) => setProjectDescription(e.target.value)}
                      placeholder={`# Project Name\n\n## Overview\nExplain what problem your project solves and who it helps...\n\n## Technical Architecture\n- Front-end / UI\n- API & Services\n- Database & Cloud Storage\n\n## How to Run\n1. Clone repo\n2. npm install\n3. npm run dev`}
                    />
                  </div>

                  {/* Tech Stack */}
                  <div>
                    <label className="text-[11px] font-mono uppercase text-slate-400 block mb-1.5">
                      Tech Stack <span className="text-slate-600">(comma-separated)</span>
                    </label>
                    <input
                      className={inputClass}
                      value={techStack}
                      onChange={(e) => setTechStack(e.target.value)}
                      placeholder="React, Next.js, Node.js, Microsoft Azure Blob Storage, Docker"
                    />
                  </div>

                  {/* Problem Statement Selection */}
                  {hackathon.ps_released && (hackathon.problem_statements || []).length > 0 && (
                    <div>
                      <label className="text-[11px] font-mono uppercase text-slate-400 block mb-1.5">
                        Aligned Problem Statement
                      </label>
                      <select
                        className={inputClass}
                        value={selectedPsId}
                        onChange={(e) => setSelectedPsId(e.target.value)}
                      >
                        <option value="">Select problem statement...</option>
                        {hackathon.problem_statements!.map((ps) => (
                          <option key={ps.id} value={ps.id}>
                            {ps.title}
                            {ps.track ? ` (${ps.track})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="flex gap-2 pt-2">
                    <Button type="submit" isLoading={submitting} className="font-mono text-xs">
                      Submit Project Deliverables
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setShowSubmitForm(false)}
                      className="font-mono text-xs"
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}
        </Card>
      )}

      {/* ─── All Submissions Gallery ──────────────────────── */}
      {submissions.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Code2 className="size-5 text-emerald-400" />
            <h2 className="text-lg font-bold font-mono text-white">
              Candidate Submissions
              <span className="text-sm font-normal text-slate-400 ml-2">
                ({submissions.length} project{submissions.length === 1 ? '' : 's'})
              </span>
            </h2>
          </div>

          <div className="space-y-3">
            {submissions.map((sub) => {
              const isExpanded = expandedSubmission === sub.id;
              return (
                <Card key={sub.id} className="bg-slate-900/40 border-slate-800 overflow-hidden">
                  {/* Collapsed header */}
                  <button
                    type="button"
                    className="w-full p-5 text-left hover:bg-slate-900/60 transition-colors"
                    onClick={() => setExpandedSubmission(isExpanded ? null : sub.id)}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-white font-semibold text-sm truncate">{sub.project_title}</p>
                          {sub.document_url && (
                            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-300 border border-sky-500/30 flex items-center gap-1 shrink-0">
                              <Cloud className="size-2.5" /> Azure Doc
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 font-mono mt-0.5">
                          by {sub.team_name}
                          {sub.track && <span className="text-emerald-400"> · {sub.track}</span>}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="flex gap-1.5">
                          {sub.document_url && <FileText className="size-3.5 text-sky-400" />}
                          {sub.github_url && <Terminal className="size-3.5 text-slate-400" />}
                          {sub.demo_url && <ExternalLink className="size-3.5 text-slate-400" />}
                          {sub.video_url && <Play className="size-3.5 text-slate-400" />}
                        </div>
                        {isExpanded ? (
                          <ChevronUp className="size-4 text-slate-400" />
                        ) : (
                          <ChevronDown className="size-4 text-slate-400" />
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {sub.tech_stack.slice(0, 5).map((t) => (
                        <span key={t} className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800/80 text-slate-400 border border-slate-700/50">
                          {t}
                        </span>
                      ))}
                      {sub.tech_stack.length > 5 && (
                        <span className="text-[10px] font-mono text-slate-500">+{sub.tech_stack.length - 5} more</span>
                      )}
                    </div>
                  </button>

                  {/* Expanded details */}
                  {isExpanded && (
                    <div className="px-5 pb-5 space-y-4 border-t border-slate-800/60">
                      {/* Description rendered as Markdown */}
                      {sub.project_description && (
                        <div className="pt-4">
                          <MarkdownRenderer content={sub.project_description} />
                        </div>
                      )}

                      {/* Links including Microsoft Blob Storage document */}
                      <div className="flex flex-wrap gap-2.5 text-xs font-mono pt-2">
                        {sub.document_url && (
                          <a
                            href={sub.document_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 transition-colors border border-sky-500/30"
                          >
                            <Cloud className="size-3.5" /> View Proposal Deck (Azure Blob)
                          </a>
                        )}
                        <a href={sub.github_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white transition-colors border border-slate-700/60">
                          <Terminal className="size-3.5" /> Repository
                        </a>
                        {sub.demo_url && (
                          <a href={sub.demo_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-300 transition-colors border border-blue-500/20">
                            <ExternalLink className="size-3.5" /> Live Demo
                          </a>
                        )}
                        {sub.video_url && (
                          <a href={sub.video_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-300 transition-colors border border-red-500/20">
                            <Play className="size-3.5" /> Watch YouTube Demo
                          </a>
                        )}
                      </div>

                      {/* Video Embed if valid YouTube */}
                      {getYouTubeEmbedUrl(sub.video_url) && (
                        <div className="pt-2">
                          <p className="text-[11px] font-mono text-slate-400 mb-1.5 flex items-center gap-1.5">
                            <Play className="size-3 text-red-400" /> Embedded Video Walkthrough:
                          </p>
                          <div className="aspect-video w-full max-w-lg rounded-lg overflow-hidden border border-slate-800 bg-slate-950">
                            <iframe
                              src={getYouTubeEmbedUrl(sub.video_url)!}
                              title={`${sub.project_title} Demo`}
                              className="w-full h-full"
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen
                            />
                          </div>
                        </div>
                      )}

                      {/* Problem statement & track */}
                      {sub.problem_statement_title && (
                        <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
                          <Tag className="size-3.5 text-emerald-400 shrink-0" />
                          <span>Problem: {sub.problem_statement_title}</span>
                        </div>
                      )}

                      {/* Tech stack (full) */}
                      <div className="flex flex-wrap gap-1.5">
                        {sub.tech_stack.map((t) => (
                          <span key={t} className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                            {t}
                          </span>
                        ))}
                      </div>

                      {/* Team members */}
                      <div className="space-y-1.5 pt-1">
                        <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500">Team Members</p>
                        <div className="flex flex-wrap gap-2">
                          {sub.members.map((m) => (
                            <div key={m.email} className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-300 bg-slate-800/60 rounded-full px-2.5 py-1 border border-slate-700/50">
                              <span className="size-1.5 rounded-full bg-emerald-400 shrink-0" />
                              {m.full_name}
                              {m.role === 'leader' && <span className="text-[9px] text-amber-400 uppercase">Lead</span>}
                            </div>
                          ))}
                        </div>
                      </div>

                      <p className="text-[10px] text-slate-600 font-mono">
                        Submitted {new Date(sub.submitted_at).toLocaleString()}
                      </p>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
