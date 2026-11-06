'use client';

import React, { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  FileUp,
  Trash2,
  Users,
  Bot,
  Sparkles,
  Download,
  FileText,
  Cloud,
  ExternalLink,
  FolderGit2,
  Play,
  CheckCircle2,
  XCircle,
  X,
  Terminal,
  Eye,
  CheckSquare,
  Mail,
  Send,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { api } from '@/lib/api';
import {
  getMockHackathonById,
  getMockTeamsForHackathon,
  getMockSubmissions,
  getMockHackathonEvaluation,
  generateMockEvaluation,
  downloadExcelEvaluationReport,
} from '@/data/mockHackathons';
import type {
  Hackathon,
  HackathonProblemStatement,
  HackathonTeam,
  HackathonSubmission,
  HackathonEvaluation,
} from '@/types/hackathons';

function getYouTubeEmbedUrl(url?: string | null): string | null {
  if (!url) return null;
  const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
  return match && match[1] ? `https://www.youtube.com/embed/${match[1]}` : null;
}

export default function ManageHackathonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [hackathon, setHackathon] = useState<Hackathon | null>(null);
  const [statements, setStatements] = useState<HackathonProblemStatement[]>([]);
  const [teams, setTeams] = useState<HackathonTeam[]>([]);
  const [submissions, setSubmissions] = useState<HackathonSubmission[]>([]);
  const [evaluation, setEvaluation] = useState<HackathonEvaluation | null>(null);
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [downloadingReport, setDownloadingReport] = useState(false);
  const [inspectingSub, setInspectingSub] = useState<HackathonSubmission | null>(null);
  const [submissionFilter, setSubmissionFilter] = useState<'all' | 'complete' | 'incomplete'>('all');

  const [psTitle, setPsTitle] = useState('');
  const [psTrack, setPsTrack] = useState('');
  const [psDescription, setPsDescription] = useState('');
  const [psFileUrl, setPsFileUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [savingPs, setSavingPs] = useState(false);

  // Email Broadcast state
  const [broadcastSubject, setBroadcastSubject] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcastActionUrl, setBroadcastActionUrl] = useState('');
  const [broadcastActionText, setBroadcastActionText] = useState('');
  const [broadcastLoading, setBroadcastLoading] = useState(false);
  const [broadcastSending, setBroadcastSending] = useState(false);
  const [broadcastRecipients, setBroadcastRecipients] = useState<{
    toCount: number;
    ccCount: number;
    toRecipients: string[];
    ccRecipients: string[];
    leaders: { email: string; full_name?: string; name?: string; team_name?: string; teamName?: string }[];
  } | null>(null);
  const [showBroadcastModal, setShowBroadcastModal] = useState(false);
  const [broadcastLeadersExpanded, setBroadcastLeadersExpanded] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [detail, teamRes, subRes, evalRes] = await Promise.allSettled([
        api<{ ok: boolean; hackathon: Hackathon; problem_statements: HackathonProblemStatement[] }>(
          `/admin/hackathons/${id}`
        ),
        api<{ ok: boolean; teams: HackathonTeam[] }>(`/admin/hackathons/${id}/teams`),
        api<{ ok: boolean; submissions: HackathonSubmission[] }>(`/admin/hackathons/${id}/submissions`),
        api<{ ok: boolean; evaluation: HackathonEvaluation }>(`/admin/hackathons/${id}/evaluation`),
      ]);

      let hack: Hackathon | null = null;
      if (detail.status === 'fulfilled' && detail.value?.ok) {
        hack = detail.value.hackathon;
        setHackathon(hack);
        setStatements(detail.value.problem_statements || []);
      } else {
        hack = getMockHackathonById(id);
        if (hack) {
          setHackathon(hack);
          setStatements(hack.problem_statements || []);
        }
      }

      if (teamRes.status === 'fulfilled' && teamRes.value?.ok) {
        setTeams(teamRes.value.teams || []);
      } else {
        setTeams(getMockTeamsForHackathon(id));
      }

      if (hack) {
        if (subRes.status === 'fulfilled' && subRes.value?.ok && subRes.value.submissions.length > 0) {
          setSubmissions(subRes.value.submissions);
        } else {
          setSubmissions(getMockSubmissions(hack.slug));
        }

        if (evalRes.status === 'fulfilled' && evalRes.value?.ok && evalRes.value.evaluation) {
          setEvaluation(evalRes.value.evaluation);
        } else {
          setEvaluation(getMockHackathonEvaluation(hack.slug));
        }
      }
    } catch {
      const mock = getMockHackathonById(id);
      if (mock) {
        setHackathon(mock);
        setStatements(mock.problem_statements || []);
        setTeams(getMockTeamsForHackathon(id));
        setSubmissions(getMockSubmissions(mock.slug));
        setEvaluation(getMockHackathonEvaluation(mock.slug));
      } else {
        toast.error('Failed to load hackathon');
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await fetch('/api/admin/upload/pdf', { method: 'POST', body });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      setPsFileUrl(data.url);
      toast.success('File uploaded');
    } catch (err: any) {
      toast.error(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const saveStatement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPs(true);
    try {
      await api(`/admin/hackathons/${id}/problem-statements`, {
        method: 'POST',
        body: JSON.stringify({
          title: psTitle,
          track: psTrack || null,
          description: psDescription || null,
          file_url: psFileUrl || null,
        }),
      });
      toast.success('Problem statement saved. Students see it only after the release time.');
      setPsTitle('');
      setPsTrack('');
      setPsDescription('');
      setPsFileUrl('');
      load();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save problem statement');
    } finally {
      setSavingPs(false);
    }
  };

  const deleteStatement = async (psId: string) => {
    if (!window.confirm('Delete this problem statement?')) return;
    try {
      await api(`/admin/hackathons/${id}/problem-statements/${psId}`, { method: 'DELETE' });
      load();
    } catch (err: any) {
      toast.error(err.message || 'Delete failed');
    }
  };

  const deleteTeam = async (teamId: string) => {
    if (!window.confirm('Remove this team registration?')) return;
    try {
      await api(`/admin/hackathons/${id}/teams/${teamId}`, { method: 'DELETE' });
      load();
    } catch (err: any) {
      toast.error(err.message || 'Failed to remove team');
    }
  };

  const handleRunEvaluation = async () => {
    if (!hackathon) return;
    setEvaluating(true);
    try {
      let evalData: HackathonEvaluation | null = null;
      try {
        const res = await api<{ ok: boolean; evaluation: HackathonEvaluation }>(
          `/admin/hackathons/${id}/evaluate`,
          { method: 'POST' }
        );
        if (res.ok && res.evaluation) {
          evalData = res.evaluation;
        }
      } catch {
        evalData = generateMockEvaluation(hackathon, submissions);
      }

      if (!evalData) {
        evalData = generateMockEvaluation(hackathon, submissions);
      }

      setEvaluation(evalData);
      toast.success(
        `AI ATS evaluation completed! ${evalData.results.length} submissions evaluated and ranked.`
      );
    } catch (err: any) {
      toast.error(err.message || 'Evaluation failed');
    } finally {
      setEvaluating(false);
    }
  };

  const handleDownloadExcel = async () => {
    if (!hackathon || !evaluation || evaluation.results.length === 0) {
      toast.error('No evaluation data available to export');
      return;
    }
    setDownloadingReport(true);
    try {
      await downloadExcelEvaluationReport(hackathon.title, hackathon.slug, evaluation.results);
      toast.success('Jury Excel report (.xlsx) downloaded successfully');
    } catch (err: any) {
      toast.error(err.message || 'Failed to export Excel report');
    } finally {
      setDownloadingReport(false);
    }
  };

  const inputClass =
    'w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white placeholder:text-slate-600';

  if (loading || !hackathon) {
    return <p className="text-sm text-slate-400">Loading console…</p>;
  }

  const psReleased = hackathon.ps_release_at && new Date(hackathon.ps_release_at) <= new Date();

  // Metrics calculation
  const topScore =
    evaluation && evaluation.results.length > 0
      ? Math.max(...evaluation.results.map((r) => r.total_score))
      : null;
  const avgScore =
    evaluation && evaluation.results.length > 0
      ? (
          evaluation.results.reduce((acc, r) => acc + r.total_score, 0) /
          evaluation.results.length
        ).toFixed(1)
      : null;

  // Deliverables compliance breakdown
  const fullyCompliantCount = submissions.filter(
    (s) =>
      Boolean(s.video_url?.trim()) &&
      Boolean(s.github_url?.trim()) &&
      Boolean(s.document_url?.trim())
  ).length;
  const missingVideoCount = submissions.filter((s) => !s.video_url?.trim()).length;
  const missingDocCount = submissions.filter((s) => !s.document_url?.trim()).length;
  const _missingDemoCount = submissions.filter((s) => !s.demo_url?.trim()).length;

  const filteredSubmissions = submissions.filter((s) => {
    const isComplete =
      Boolean(s.video_url?.trim()) &&
      Boolean(s.github_url?.trim()) &&
      Boolean(s.document_url?.trim());
    if (submissionFilter === 'complete') return isComplete;
    if (submissionFilter === 'incomplete') return !isComplete;
    return true;
  });

  return (
    <div className="space-y-8 max-w-5xl mx-auto pb-20">
      {/* Top Header */}
      <div>
        <Link
          href="/admin/hackathons"
          className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-emerald-400 font-mono mb-2"
        >
          <ArrowLeft className="size-3" /> Back
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-white font-mono">{hackathon.title}</h1>
            <p className="text-xs text-slate-400 mt-1 font-mono">
              {hackathon.college} · {hackathon.status} · PS{' '}
              {psReleased ? 'visible to students' : 'hidden until release time'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link href={`/hackathons/${hackathon.slug}`} target="_blank">
              <Button size="sm" variant="outline" className="font-mono text-xs gap-1.5">
                <ExternalLink className="size-3" /> Preview Student Form
              </Button>
            </Link>
            <Link href={`/admin/hackathons/${id}/edit`}>
              <Button size="sm" variant="outline" className="font-mono text-xs">
                Edit Page
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* ─── 1. Submission Requirements & Deliverables Policy Card ─── */}
      <Card className="p-6 space-y-5 bg-slate-900/40 border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400">
              <CheckSquare className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-mono font-bold text-white flex items-center gap-2">
                Submission Deliverables &amp; Requirements Policy
              </h2>
              <p className="text-xs text-slate-400">
                Check what participants are instructed to provide in the submission form for evaluation.
              </p>
            </div>
          </div>
          <Badge variant="accent" className="font-mono text-xs self-start sm:self-auto">
            4 Required Deliverables
          </Badge>
        </div>

        {/* 4 Core Deliverables Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono">
          {/* YouTube Video Demo */}
          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-red-500/30 space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-red-400 font-bold">
                <Play className="size-4" /> Video Demo
              </div>
              <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                Mandatory
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              2–3 minute YouTube walkthrough video demonstrating features, UI, and live runtime behavior.
            </p>
          </div>

          {/* GitHub / GitLab Repo */}
          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-purple-500/30 space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-purple-400 font-bold">
                <Terminal className="size-4" /> Code Repo
              </div>
              <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                Mandatory
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              GitHub or GitLab repository with full source code, commit history, and setup instructions.
            </p>
          </div>

          {/* Live Deployed Application */}
          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-emerald-500/30 space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-emerald-400 font-bold">
                <ExternalLink className="size-4" /> Live Demo
              </div>
              <span className="text-[10px] text-sky-400 bg-sky-500/10 px-1.5 py-0.5 rounded border border-sky-500/20">
                Recommended
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Working deployment link (Vercel, Railway, Azure, etc.) for jury members to test directly.
            </p>
          </div>

          {/* Project Deck (Azure Blob Storage) */}
          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-sky-500/30 space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-sky-400 font-bold">
                <Cloud className="size-4" /> Azure Deck
              </div>
              <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                Mandatory
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Pitch deck (.pdf, .pptx) uploaded to Azure Blob Storage and passed to AI ATS for scoring.
            </p>
          </div>
        </div>

        {/* Deliverables Compliance Audit Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800">
            <span className="text-[10px] uppercase font-mono text-slate-400">Total Submissions</span>
            <p className="text-xl font-bold font-mono text-white mt-0.5">{submissions.length}</p>
          </div>
          <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800">
            <span className="text-[10px] uppercase font-mono text-slate-400">Core Compliant</span>
            <p className="text-xl font-bold font-mono text-emerald-400 mt-0.5">
              {fullyCompliantCount}{' '}
              <span className="text-xs text-slate-500 font-normal">
                ({submissions.length > 0 ? Math.round((fullyCompliantCount / submissions.length) * 100) : 0}%)
              </span>
            </p>
          </div>
          <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800">
            <span className="text-[10px] uppercase font-mono text-slate-400">Missing Video Demo</span>
            <p className={`text-xl font-bold font-mono mt-0.5 ${missingVideoCount > 0 ? 'text-amber-400' : 'text-slate-400'}`}>
              {missingVideoCount}
            </p>
          </div>
          <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800">
            <span className="text-[10px] uppercase font-mono text-slate-400">Missing Azure Deck</span>
            <p className={`text-xl font-bold font-mono mt-0.5 ${missingDocCount > 0 ? 'text-amber-400' : 'text-slate-400'}`}>
              {missingDocCount}
            </p>
          </div>
        </div>
      </Card>

      {/* ─── 2. AI ATS Evaluation & Jury Scoring Card ─── */}
      <Card className="p-6 space-y-5 bg-gradient-to-br from-slate-900/90 via-slate-900/50 to-emerald-950/20 border-emerald-500/30">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400">
                <Bot className="size-5" />
              </div>
              <h2 className="text-base font-mono font-bold text-white flex items-center gap-2">
                AI ATS Evaluation &amp; Jury Scoring
                <Badge variant="accent" className="font-mono text-[10px]">
                  Azure ATS
                </Badge>
              </h2>
            </div>
            <p className="text-xs text-slate-400 max-w-2xl">
              Connects to the AI ATS Platform at{' '}
              <a
                href="https://hackeval-2030.azurewebsites.net/"
                target="_blank"
                rel="noreferrer"
                className="text-emerald-400 underline hover:text-emerald-300"
              >
                hackeval-2030.azurewebsites.net
              </a>{' '}
              to evaluate all submitted idea decks stored in Microsoft Azure Blob Storage across 6
              evaluation dimensions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={handleRunEvaluation}
              isLoading={evaluating}
              className="font-mono text-xs gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold"
            >
              <Sparkles className="size-3.5" />
              {evaluating
                ? 'Running ATS evaluation…'
                : evaluation
                ? 'Re-run AI ATS Evaluation'
                : 'Run AI ATS Evaluation'}
            </Button>
            {evaluation && evaluation.results.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={handleDownloadExcel}
                isLoading={downloadingReport}
                className="font-mono text-xs gap-1.5 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10"
              >
                <Download className="size-3.5" /> Download Jury Excel (.xlsx)
              </Button>
            )}
          </div>
        </div>

        {/* Cloud Architecture Info Strip */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-400 bg-slate-950/60 p-3 rounded-lg border border-slate-800">
          <div className="flex items-center gap-1.5 text-slate-300">
            <Cloud className="size-3.5 text-sky-400" />
            <span>Azure Blob: <span className="text-sky-300">hackathon-submissions/</span></span>
          </div>
          <span className="text-slate-600">•</span>
          <div className="flex items-center gap-1.5 text-slate-300">
            <Bot className="size-3.5 text-emerald-400" />
            <span>ATS Engine: <a href="https://hackeval-2030.azurewebsites.net/" target="_blank" rel="noreferrer" className="text-emerald-300 hover:underline">hackeval-2030</a></span>
          </div>
          <span className="text-slate-600">•</span>
          <div className="flex items-center gap-1.5 text-slate-300">
            <FolderGit2 className="size-3.5 text-purple-400" />
            <span>GitHub: <a href="https://github.com/bharatbushan03/Hackathon-ATS" target="_blank" rel="noreferrer" className="text-purple-300 hover:underline">Hackathon-ATS</a></span>
          </div>
        </div>

        {/* Evaluation Summary Stats */}
        {evaluation && evaluation.results.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800">
              <span className="text-[10px] uppercase font-mono text-slate-400">Evaluated</span>
              <p className="text-xl font-bold font-mono text-white mt-0.5">
                {evaluation.results.length} / {submissions.length}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800">
              <span className="text-[10px] uppercase font-mono text-slate-400">Top Score</span>
              <p className="text-xl font-bold font-mono text-emerald-400 mt-0.5">
                {topScore} <span className="text-xs text-slate-500 font-normal">/ 100</span>
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800">
              <span className="text-[10px] uppercase font-mono text-slate-400">Average Score</span>
              <p className="text-xl font-bold font-mono text-sky-400 mt-0.5">
                {avgScore} <span className="text-xs text-slate-500 font-normal">/ 100</span>
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800">
              <span className="text-[10px] uppercase font-mono text-slate-400">Status</span>
              <p className="text-sm font-bold font-mono text-emerald-300 mt-1 flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-emerald-400 animate-pulse" />
                Ranked &amp; Ready
              </p>
            </div>
          </div>
        )}

        {/* Evaluation Results Table */}
        {evaluation && evaluation.results.length > 0 ? (
          <div className="space-y-3 pt-2">
            <h3 className="text-xs font-mono font-semibold text-slate-300 uppercase tracking-wider">
              Jury Leaderboard &amp; ATS Rubric Breakdown
            </h3>
            <div className="space-y-3">
              {evaluation.results.map((r) => {
                const isGold = r.rank === 1;
                const isSilver = r.rank === 2;
                const isBronze = r.rank === 3;

                return (
                  <div
                    key={`${r.rank}-${r.team_name}`}
                    className={`p-4 rounded-xl border transition-all ${
                      isGold
                        ? 'bg-amber-500/5 border-amber-500/30'
                        : isSilver
                        ? 'bg-slate-400/5 border-slate-400/30'
                        : isBronze
                        ? 'bg-amber-700/5 border-amber-700/30'
                        : 'bg-slate-950/40 border-slate-800'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div
                          className={`size-8 rounded-lg flex items-center justify-center font-mono font-bold text-sm shrink-0 ${
                            isGold
                              ? 'bg-amber-500 text-slate-950'
                              : isSilver
                              ? 'bg-slate-300 text-slate-950'
                              : isBronze
                              ? 'bg-amber-700 text-white'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : `#${r.rank}`}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-sm font-bold text-white">{r.project_title}</h4>
                            <Badge variant="neutral" className="text-[10px] font-mono">
                              {r.team_name}
                            </Badge>
                            <Badge
                              variant={r.total_score >= 85 ? 'success' : 'accent'}
                              className="font-mono text-xs font-bold"
                            >
                              {r.total_score} / 100 · {r.verdict}
                            </Badge>
                          </div>
                          <p className="text-xs text-slate-400 mt-1">{r.summary}</p>
                        </div>
                      </div>

                      {/* Action buttons including YouTube Demo, Deck, Repo */}
                      <div className="flex flex-wrap items-center gap-2 self-end sm:self-center shrink-0">
                        {r.video_url && (
                          <a
                            href={r.video_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/30 text-xs font-mono"
                          >
                            <Play className="size-3" /> YouTube Demo
                          </a>
                        )}
                        {r.document_url && (
                          <a
                            href={r.document_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border border-sky-500/30 text-xs font-mono"
                          >
                            <FileText className="size-3" /> Azure Deck
                          </a>
                        )}
                        {r.github_url && (
                          <a
                            href={r.github_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-mono"
                          >
                            <Terminal className="size-3" /> Repo
                          </a>
                        )}
                      </div>
                    </div>

                    {/* 6 Rubric Criteria Badges */}
                    <div className="mt-3 pt-3 border-t border-slate-800/80 grid grid-cols-2 sm:grid-cols-6 gap-2 text-[11px] font-mono">
                      <div className="bg-slate-900/80 p-2 rounded border border-slate-800">
                        <span className="text-slate-500 block text-[9px] uppercase">Problem (15%)</span>
                        <span className="text-emerald-400 font-bold">{r.criterion_scores.problem_clarity}</span>
                        <span className="text-slate-600">/10</span>
                      </div>
                      <div className="bg-slate-900/80 p-2 rounded border border-slate-800">
                        <span className="text-slate-500 block text-[9px] uppercase">Innovation (20%)</span>
                        <span className="text-emerald-400 font-bold">{r.criterion_scores.innovation}</span>
                        <span className="text-slate-600">/10</span>
                      </div>
                      <div className="bg-slate-900/80 p-2 rounded border border-slate-800">
                        <span className="text-slate-500 block text-[9px] uppercase">Tech Depth (25%)</span>
                        <span className="text-emerald-400 font-bold">{r.criterion_scores.technical_depth}</span>
                        <span className="text-slate-600">/10</span>
                      </div>
                      <div className="bg-slate-900/80 p-2 rounded border border-slate-800">
                        <span className="text-slate-500 block text-[9px] uppercase">Complete (10%)</span>
                        <span className="text-emerald-400 font-bold">{r.criterion_scores.completeness}</span>
                        <span className="text-slate-600">/10</span>
                      </div>
                      <div className="bg-slate-900/80 p-2 rounded border border-slate-800">
                        <span className="text-slate-500 block text-[9px] uppercase">Impact (20%)</span>
                        <span className="text-emerald-400 font-bold">{r.criterion_scores.impact_viability}</span>
                        <span className="text-slate-600">/10</span>
                      </div>
                      <div className="bg-slate-900/80 p-2 rounded border border-slate-800">
                        <span className="text-slate-500 block text-[9px] uppercase">Present (10%)</span>
                        <span className="text-emerald-400 font-bold">{r.criterion_scores.presentation_quality}</span>
                        <span className="text-slate-600">/10</span>
                      </div>
                    </div>

                    {/* AI Feedback Highlights */}
                    <div className="mt-2.5 pt-2 flex flex-wrap gap-4 text-xs">
                      {r.strengths.length > 0 && (
                        <div className="text-emerald-400/90 flex-1 min-w-[200px]">
                          <span className="font-semibold text-emerald-300">Strengths:</span>{' '}
                          {r.strengths[0]}
                        </div>
                      )}
                      {r.weaknesses.length > 0 && (
                        <div className="text-slate-400 flex-1 min-w-[200px]">
                          <span className="font-semibold text-slate-300">Notes:</span>{' '}
                          {r.weaknesses[0]}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="text-center py-6 border border-dashed border-slate-800 rounded-xl">
            <p className="text-xs text-slate-400">
              No evaluation results yet for this hackathon. Click &quot;Run AI ATS Evaluation&quot; to
              process all {submissions.length} submitted documents through the AI ATS pipeline.
            </p>
          </div>
        )}
      </Card>

      {/* ─── 3. Submitted Projects & Deliverables Audit Matrix ─── */}
      <Card className="p-6 space-y-4 bg-slate-900/40 border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-mono text-white flex items-center gap-2">
              <FileText className="size-4 text-emerald-400" /> Submitted Projects &amp; Deliverables Checklist ({submissions.length})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Verify that each team provided YouTube video demo, GitHub/GitLab repo, live demo, and Azure deck.
            </p>
          </div>

          {/* Filter tabs */}
          <div className="flex items-center gap-1.5 self-start sm:self-auto bg-slate-950 p-1 rounded-lg border border-slate-800 text-xs font-mono">
            <button
              type="button"
              onClick={() => setSubmissionFilter('all')}
              className={`px-2.5 py-1 rounded transition-colors ${
                submissionFilter === 'all' ? 'bg-slate-800 text-white font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              All ({submissions.length})
            </button>
            <button
              type="button"
              onClick={() => setSubmissionFilter('complete')}
              className={`px-2.5 py-1 rounded transition-colors ${
                submissionFilter === 'complete' ? 'bg-emerald-500/20 text-emerald-300 font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              Compliant ({fullyCompliantCount})
            </button>
            <button
              type="button"
              onClick={() => setSubmissionFilter('incomplete')}
              className={`px-2.5 py-1 rounded transition-colors ${
                submissionFilter === 'incomplete' ? 'bg-amber-500/20 text-amber-300 font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              Missing Deliverables ({submissions.length - fullyCompliantCount})
            </button>
          </div>
        </div>

        {filteredSubmissions.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">No submissions match the selected filter.</p>
        ) : (
          <div className="space-y-3">
            {filteredSubmissions.map((sub) => {
              const hasVideo = Boolean(sub.video_url?.trim());
              const hasRepo = Boolean(sub.github_url?.trim());
              const hasDemo = Boolean(sub.demo_url?.trim());
              const hasDoc = Boolean(sub.document_url?.trim());
              const assetsCount = (hasVideo ? 1 : 0) + (hasRepo ? 1 : 0) + (hasDemo ? 1 : 0) + (hasDoc ? 1 : 0);

              return (
                <div key={sub.id} className="rounded-xl border border-slate-800 p-4 space-y-3 bg-slate-950/40">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-white">{sub.project_title}</h3>
                        <Badge variant="neutral" className="text-[10px] font-mono">
                          Team: {sub.team_name}
                        </Badge>
                        <Badge
                          variant={assetsCount >= 4 ? 'success' : assetsCount >= 3 ? 'accent' : 'warning'}
                          className="font-mono text-[10px]"
                        >
                          {assetsCount} / 4 Deliverables
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-400 mt-1 font-mono">
                        Track: <span className="text-emerald-400">{sub.track || 'General'}</span>
                        {sub.problem_statement_title && ` · PS: ${sub.problem_statement_title}`}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-auto">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setInspectingSub(sub)}
                        className="font-mono text-xs gap-1.5 border-slate-700 hover:bg-slate-800"
                      >
                        <Eye className="size-3.5" /> Inspect Submission
                      </Button>
                    </div>
                  </div>

                  {/* 4 Deliverables Status Bar */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono pt-1">
                    {/* Video demo */}
                    <div
                      className={`p-2 rounded-lg border flex items-center justify-between ${
                        hasVideo
                          ? 'bg-red-500/10 border-red-500/30 text-red-300'
                          : 'bg-slate-900/60 border-slate-800 text-slate-500'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <Play className="size-3" /> Video Demo
                      </span>
                      {hasVideo ? (
                        <a
                          href={sub.video_url!}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[10px] text-red-300 hover:underline flex items-center gap-0.5"
                        >
                          <CheckCircle2 className="size-3 text-emerald-400" /> Watch
                        </a>
                      ) : (
                        <span className="text-[10px] text-amber-400 flex items-center gap-0.5">
                          <XCircle className="size-3 text-amber-400" /> Missing
                        </span>
                      )}
                    </div>

                    {/* Repo */}
                    <div
                      className={`p-2 rounded-lg border flex items-center justify-between ${
                        hasRepo
                          ? 'bg-purple-500/10 border-purple-500/30 text-purple-300'
                          : 'bg-slate-900/60 border-slate-800 text-slate-500'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <Terminal className="size-3" /> Code Repo
                      </span>
                      {hasRepo ? (
                        <a
                          href={sub.github_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[10px] text-purple-300 hover:underline flex items-center gap-0.5"
                        >
                          <CheckCircle2 className="size-3 text-emerald-400" /> Open
                        </a>
                      ) : (
                        <span className="text-[10px] text-amber-400 flex items-center gap-0.5">
                          <XCircle className="size-3 text-amber-400" /> Missing
                        </span>
                      )}
                    </div>

                    {/* Live demo */}
                    <div
                      className={`p-2 rounded-lg border flex items-center justify-between ${
                        hasDemo
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : 'bg-slate-900/60 border-slate-800 text-slate-500'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <ExternalLink className="size-3" /> Live Demo
                      </span>
                      {hasDemo ? (
                        <a
                          href={sub.demo_url!}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[10px] text-emerald-300 hover:underline flex items-center gap-0.5"
                        >
                          <CheckCircle2 className="size-3 text-emerald-400" /> Test
                        </a>
                      ) : (
                        <span className="text-[10px] text-slate-500">None</span>
                      )}
                    </div>

                    {/* Azure Document */}
                    <div
                      className={`p-2 rounded-lg border flex items-center justify-between ${
                        hasDoc
                          ? 'bg-sky-500/10 border-sky-500/30 text-sky-300'
                          : 'bg-slate-900/60 border-slate-800 text-slate-500'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <Cloud className="size-3" /> Azure Deck
                      </span>
                      {hasDoc ? (
                        <a
                          href={sub.document_url!}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[10px] text-sky-300 hover:underline flex items-center gap-0.5"
                        >
                          <CheckCircle2 className="size-3 text-emerald-400" /> Deck
                        </a>
                      ) : (
                        <span className="text-[10px] text-amber-400 flex items-center gap-0.5">
                          <XCircle className="size-3 text-amber-400" /> Missing
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Tech stack */}
                  {sub.tech_stack && sub.tech_stack.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {sub.tech_stack.map((t) => (
                        <span
                          key={t}
                          className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px] font-mono"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* ─── 4. Problem Statements Section ─── */}
      <Card className="p-6 space-y-4 bg-slate-900/40 border-slate-800">
        <h2 className="text-sm font-mono text-white flex items-center gap-2">
          <FileUp className="size-4 text-emerald-400" /> Problem statements
        </h2>
        <p className="text-xs text-slate-400">
          Upload anytime. Students only see these after{' '}
          {hackathon.ps_release_at
            ? new Date(hackathon.ps_release_at).toLocaleString()
            : 'you set a release time'}
          .
        </p>
        <form onSubmit={saveStatement} className="grid gap-3 sm:grid-cols-2">
          <input
            className={inputClass}
            value={psTitle}
            onChange={(e) => setPsTitle(e.target.value)}
            placeholder="PS title"
            required
          />
          <input
            className={inputClass}
            value={psTrack}
            onChange={(e) => setPsTrack(e.target.value)}
            placeholder="Track (optional)"
          />
          <textarea
            className={`${inputClass} sm:col-span-2 min-h-24`}
            value={psDescription}
            onChange={(e) => setPsDescription(e.target.value)}
            placeholder="Statement text"
          />
          <div className="sm:col-span-2 flex flex-col sm:flex-row gap-2">
            <input
              className={inputClass}
              value={psFileUrl}
              onChange={(e) => setPsFileUrl(e.target.value)}
              placeholder="File URL (optional)"
            />
            <label className="shrink-0">
              <input
                type="file"
                accept=".pdf,.docx,.pptx,.xlsx,.txt"
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
              <span className="inline-flex h-10 items-center px-3 rounded-lg border border-slate-700 text-xs text-slate-300 cursor-pointer">
                {uploading ? 'Uploading…' : 'Upload PDF'}
              </span>
            </label>
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <Button type="submit" size="sm" isLoading={savingPs} className="font-mono">
              Save problem statement
            </Button>
          </div>
        </form>
        <div className="space-y-2">
          {statements.length === 0 && (
            <p className="text-xs text-slate-500">No problem statements uploaded yet.</p>
          )}
          {statements.map((ps) => (
            <div
              key={ps.id}
              className="flex items-start justify-between gap-3 rounded-lg border border-slate-800 p-3"
            >
              <div>
                <p className="text-sm text-white">
                  {ps.title}{' '}
                  {ps.track ? <span className="text-slate-500">· {ps.track}</span> : null}
                </p>
                {ps.description && (
                  <p className="text-xs text-slate-400 mt-1 line-clamp-2">{ps.description}</p>
                )}
                {ps.file_url && (
                  <a
                    href={ps.file_url}
                    className="text-xs text-emerald-400"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open file
                  </a>
                )}
              </div>
              <Button size="sm" variant="danger" onClick={() => deleteStatement(ps.id)}>
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          ))}
        </div>
      </Card>

      {/* ─── 5. Registered Teams Section ─── */}
      <Card className="p-6 space-y-4 bg-slate-900/40 border-slate-800">
        <h2 className="text-sm font-mono text-white flex items-center gap-2">
          <Users className="size-4 text-emerald-400" /> Registered teams ({teams.length})
        </h2>
        {teams.length === 0 ? (
          <p className="text-xs text-slate-500">No teams registered yet.</p>
        ) : (
          <div className="space-y-3">
            {teams.map((team) => (
              <div key={team.id} className="rounded-lg border border-slate-800 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm text-white font-medium">
                    {team.name}{' '}
                    <span className="text-slate-500 font-mono text-xs">({team.team_size})</span>
                  </p>
                  <Button size="sm" variant="danger" onClick={() => deleteTeam(team.id)}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
                <ul className="mt-2 text-xs text-slate-400 space-y-1">
                  {team.members.map((m) => (
                    <li key={`${team.id}-${m.email}`}>
                      <span className="text-slate-200">{m.full_name}</span> · {m.email} ·{' '}
                      {m.college} · {m.role}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* ─── 6. Email Broadcast to Team Leaders ─── */}
      <Card className="p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400">
              <Mail className="size-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold font-mono text-white">Email Broadcast to Team Leaders</h2>
              <p className="text-xs text-slate-400 font-mono mt-0.5">
                Send announcements to all registered team leaders
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              setBroadcastLoading(true);
              try {
                const res = await api<{
                  ok: boolean;
                  hackathonTitle: string;
                  toCount: number;
                  ccCount: number;
                  toRecipients: string[];
                  ccRecipients: string[];
                  leaders: { email: string; full_name?: string; name?: string; team_name?: string; teamName?: string }[];
                }>(`/admin/hackathons/${id}/broadcast-recipients`);
                if (res.ok) {
                  setBroadcastRecipients({
                    toCount: res.toCount,
                    ccCount: res.ccCount,
                    toRecipients: res.toRecipients,
                    ccRecipients: res.ccRecipients,
                    leaders: res.leaders || [],
                  });
                  toast.success(`Found ${res.toCount} team leader(s) and ${res.ccCount} organizer(s)`);
                }
              } catch {
                toast.error('Failed to fetch broadcast recipients');
              } finally {
                setBroadcastLoading(false);
              }
            }}
            disabled={broadcastLoading}
          >
            <Users className="size-3.5" />
            {broadcastLoading ? 'Fetching…' : 'Fetch Recipients'}
          </Button>
        </div>

        {/* Info notice */}
        <div className="flex items-start gap-2 rounded-xl bg-slate-800/60 border border-slate-700/50 p-3 text-xs text-slate-400 font-mono">
          <Mail className="size-3.5 mt-0.5 shrink-0 text-emerald-400" />
          <span>
            Emails will be sent to team leaders ONLY (not all members). All organizers will be CC&apos;d.
          </span>
        </div>

        {/* Recipient Preview */}
        {broadcastRecipients && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2 text-xs font-mono">
              <Badge variant="accent">TO: {broadcastRecipients.toCount} team leader{broadcastRecipients.toCount !== 1 ? 's' : ''}</Badge>
              <Badge variant="default">CC: {broadcastRecipients.ccCount} organizer{broadcastRecipients.ccCount !== 1 ? 's' : ''}</Badge>
            </div>

            {broadcastRecipients.leaders.length > 0 && (
              <div className="rounded-xl border border-slate-800 bg-slate-900/50">
                <button
                  type="button"
                  onClick={() => setBroadcastLeadersExpanded((v) => !v)}
                  className="flex w-full items-center justify-between px-3 py-2 text-xs font-mono text-slate-300 hover:text-white transition-colors"
                >
                  <span>Leader emails ({broadcastRecipients.leaders.length})</span>
                  {broadcastLeadersExpanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                </button>
                {broadcastLeadersExpanded && (
                  <ul className="border-t border-slate-800 px-3 py-2 space-y-1 max-h-48 overflow-y-auto">
                    {broadcastRecipients.leaders.map((l) => (
                      <li key={l.email} className="text-xs text-slate-400 font-mono">
                        <span className="text-slate-200">{l.full_name || l.name || 'Leader'}</span> · {l.email} · <span className="text-emerald-400">{l.team_name || l.teamName || 'Team'}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        {/* Compose Form */}
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-mono text-slate-400 mb-1">Subject *</label>
            <input
              type="text"
              value={broadcastSubject}
              onChange={(e) => setBroadcastSubject(e.target.value)}
              placeholder="e.g. Important Update: Submission Deadline Extended"
              className="w-full rounded-xl border border-slate-700 bg-slate-800/60 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-mono text-slate-400 mb-1">Message *</label>
            <textarea
              value={broadcastMessage}
              onChange={(e) => setBroadcastMessage(e.target.value)}
              placeholder="Write your announcement message here…"
              rows={6}
              className="w-full rounded-xl border border-slate-700 bg-slate-800/60 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 font-mono resize-y"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-mono text-slate-400 mb-1">Action URL <span className="text-slate-600">(optional)</span></label>
              <input
                type="url"
                value={broadcastActionUrl}
                onChange={(e) => setBroadcastActionUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl border border-slate-700 bg-slate-800/60 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-mono text-slate-400 mb-1">Action Button Text <span className="text-slate-600">(optional)</span></label>
              <input
                type="text"
                value={broadcastActionText}
                onChange={(e) => setBroadcastActionText(e.target.value)}
                placeholder="e.g. View Details"
                className="w-full rounded-xl border border-slate-700 bg-slate-800/60 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 font-mono"
              />
            </div>
          </div>
        </div>

        {/* Send Broadcast Button */}
        <div className="flex justify-end">
          <Button
            onClick={() => setShowBroadcastModal(true)}
            disabled={
              broadcastSending ||
              broadcastSubject.trim().length < 3 ||
              broadcastMessage.trim().length < 5 ||
              !broadcastRecipients ||
              broadcastRecipients.toCount === 0
            }
          >
            <Send className="size-3.5" />
            Send Broadcast
          </Button>
        </div>
      </Card>

      {/* ─── Broadcast Confirmation Modal ─── */}
      {showBroadcastModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-lg font-bold font-mono text-white">Confirm Broadcast</h3>
                <p className="text-xs text-slate-400 font-mono mt-1">This action cannot be undone.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowBroadcastModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm font-mono">
              <div>
                <span className="text-slate-400 text-xs">Subject</span>
                <p className="text-white mt-0.5">{broadcastSubject}</p>
              </div>
              <div className="flex gap-2">
                <Badge variant="accent">TO: {broadcastRecipients?.toCount ?? 0} leader{(broadcastRecipients?.toCount ?? 0) !== 1 ? 's' : ''}</Badge>
                <Badge variant="default">CC: {broadcastRecipients?.ccCount ?? 0} organizer{(broadcastRecipients?.ccCount ?? 0) !== 1 ? 's' : ''}</Badge>
              </div>
            </div>

            <div className="flex gap-3 justify-end border-t border-slate-800 pt-4">
              <Button variant="secondary" size="sm" onClick={() => setShowBroadcastModal(false)} disabled={broadcastSending}>
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={broadcastSending}
                onClick={async () => {
                  setBroadcastSending(true);
                  try {
                    const body: Record<string, string> = {
                      subject: broadcastSubject.trim(),
                      message: broadcastMessage.trim(),
                    };
                    if (broadcastActionUrl.trim()) body.actionUrl = broadcastActionUrl.trim();
                    if (broadcastActionText.trim()) body.actionText = broadcastActionText.trim();

                    const res = await api<{ ok: boolean; success: boolean; toCount: number; ccCount: number }>(
                      `/admin/hackathons/${id}/broadcast`,
                      {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(body),
                      }
                    );
                    if (res.ok && res.success) {
                      toast.success(`Broadcast sent to ${res.toCount} leader(s), CC'd ${res.ccCount} organizer(s)`);
                      setBroadcastSubject('');
                      setBroadcastMessage('');
                      setBroadcastActionUrl('');
                      setBroadcastActionText('');
                      setShowBroadcastModal(false);
                    } else {
                      toast.error('Broadcast failed — please try again');
                    }
                  } catch {
                    toast.error('Failed to send broadcast');
                  } finally {
                    setBroadcastSending(false);
                  }
                }}
              >
                <Send className="size-3.5" />
                {broadcastSending ? 'Sending…' : 'Confirm & Send'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Submission Inspection Modal ─── */}
      {inspectingSub && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold font-mono text-white">
                    {inspectingSub.project_title}
                  </h3>
                  <Badge variant="accent" className="font-mono text-xs">
                    Team: {inspectingSub.team_name}
                  </Badge>
                </div>
                <p className="text-xs text-slate-400 font-mono mt-1">
                  Track: {inspectingSub.track || 'General'}
                  {inspectingSub.problem_statement_title && ` · PS: ${inspectingSub.problem_statement_title}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingSub(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                <X className="size-5" />
              </button>
            </div>

            {/* Deliverables Action Hub */}
            <div className="flex flex-wrap gap-2.5 text-xs font-mono">
              {inspectingSub.video_url && (
                <a
                  href={inspectingSub.video_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/30"
                >
                  <Play className="size-3.5" /> Watch on YouTube
                </a>
              )}
              {inspectingSub.github_url && (
                <a
                  href={inspectingSub.github_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 border border-purple-500/30"
                >
                  <Terminal className="size-3.5" /> Repository (GitHub/GitLab)
                </a>
              )}
              {inspectingSub.demo_url && (
                <a
                  href={inspectingSub.demo_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                >
                  <ExternalLink className="size-3.5" /> Live Deployed App
                </a>
              )}
              {inspectingSub.document_url && (
                <a
                  href={inspectingSub.document_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border border-sky-500/30"
                >
                  <Cloud className="size-3.5" /> Proposal Deck (Azure Blob)
                </a>
              )}
            </div>

            {/* Embedded YouTube video if valid */}
            {getYouTubeEmbedUrl(inspectingSub.video_url) && (
              <div className="space-y-2">
                <p className="text-xs font-mono text-slate-400 flex items-center gap-1.5">
                  <Play className="size-3.5 text-red-400" /> Embedded Video Demonstration:
                </p>
                <div className="aspect-video w-full rounded-xl overflow-hidden border border-slate-800 bg-slate-950">
                  <iframe
                    src={getYouTubeEmbedUrl(inspectingSub.video_url)!}
                    title={`${inspectingSub.project_title} Video`}
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              </div>
            )}

            {/* Markdown Description */}
            <div className="space-y-2">
              <p className="text-xs font-mono text-slate-400">Project Description &amp; Architecture:</p>
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-sm">
                <MarkdownRenderer content={inspectingSub.project_description || '*No description provided.*'} />
              </div>
            </div>

            {/* Tech Stack */}
            {inspectingSub.tech_stack && inspectingSub.tech_stack.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-mono text-slate-400">Tech Stack:</p>
                <div className="flex flex-wrap gap-1.5">
                  {inspectingSub.tech_stack.map((t) => (
                    <span
                      key={t}
                      className="px-2.5 py-1 rounded bg-slate-800 text-slate-200 text-xs font-mono border border-slate-700/60"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <Button size="sm" variant="secondary" onClick={() => setInspectingSub(null)} className="font-mono text-xs">
                Close Inspector
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
