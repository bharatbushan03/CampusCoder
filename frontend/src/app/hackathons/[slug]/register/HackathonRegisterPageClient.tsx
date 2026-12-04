'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Search, UserMinus, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { EligibleStudent, Hackathon } from '@/types/hackathons';

export default function HackathonRegisterPageClient() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug;
  const router = useRouter();
  const { user, profile, loading: authLoading } = useAuth();
  const [hackathon, setHackathon] = useState<Hackathon | null>(null);
  const [teamName, setTeamName] = useState('');
  const [teamSize, setTeamSize] = useState(1);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<EligibleStudent[]>([]);
  const [teammates, setTeammates] = useState<EligibleStudent[]>([]);
  const [searching, setSearching] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!slug) return;
    api<{ ok: boolean; hackathon: Hackathon }>(`/hackathons/${slug}`)
      .then((data) => {
        if (data.hackathon) {
          setHackathon(data.hackathon);
          setTeamSize(data.hackathon.min_team_size);
        } else {
          toast.error('Hackathon not found');
        }
      })
      .catch((err: any) => {
        toast.error(err?.message || 'Failed to load hackathon');
      });
  }, [slug]);

  const needed = Math.max(0, teamSize - 1);
  const sizeOptions = useMemo(() => {
    if (!hackathon) return [1];
    const opts: number[] = [];
    for (let n = hackathon.min_team_size; n <= hackathon.max_team_size; n += 1) opts.push(n);
    return opts;
  }, [hackathon]);

  const search = async () => {
    if (!slug || query.trim().length < 2) return;
    setSearching(true);
    try {
      const data = await api<{ ok: boolean; students: EligibleStudent[] }>(
        `/hackathons/${slug}/lookup-student?q=${encodeURIComponent(query.trim())}`
      );
      const list = (data.students || []).filter(
        (s) => s.id !== user?.id && !teammates.some((t) => t.id === s.id)
      );
      setResults(list);
      if (list.length === 0) {
        toast.error('No matching CampusCoder student found for this campus.');
      }
    } catch (err: any) {
      setResults([]);
      toast.error(err?.message || 'Student lookup failed.');
    } finally {
      setSearching(false);
    }
  };

  const addTeammate = (student: EligibleStudent) => {
    if (teammates.length >= needed) {
      toast.error(`This team size only needs ${needed} teammate${needed === 1 ? '' : 's'}.`);
      return;
    }
    setTeammates((prev) => [...prev, student]);
    setResults((prev) => prev.filter((s) => s.id !== student.id));
    setQuery('');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slug) return;
    if (teammates.length !== needed) {
      toast.error(
        needed === 0
          ? 'Solo registration needs no teammates.'
          : `Select ${needed} registered teammate${needed === 1 ? '' : 's'}.`
      );
      return;
    }
    setSubmitting(true);
    try {
      await api(`/hackathons/${slug}/register`, {
        method: 'POST',
        body: JSON.stringify({
          team_name: teamName,
          team_size: teamSize,
          teammate_emails: teammates.map((t) => t.email),
        }),
      });
      toast.success('Team registered');
      router.push(`/hackathons/${slug}`);
    } catch (err: any) {
      const message = err instanceof ApiError ? err.message : err?.message;
      toast.error(message || 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/50';

  if (authLoading) return <p className="max-w-xl mx-auto px-4 py-16 text-slate-400">Checking session…</p>;

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 space-y-4">
        <h1 className="text-xl font-bold text-white">Campus Registration</h1>
        <p className="text-slate-300 text-sm">Log in with your CampusCoder account to register for this hackathon.</p>
        <div className="flex flex-wrap items-center gap-3">
          <Link href={`/login?redirect=/hackathons/${slug}/register`}>
            <Button>Go to login</Button>
          </Link>
        </div>
      </div>
    );
  }

  if (!hackathon) return <p className="max-w-xl mx-auto px-4 py-16 text-slate-400">Loading…</p>;

  return (
    <div className="max-w-xl mx-auto px-4 py-10 space-y-6">
      <Link href={`/hackathons/${slug}`} className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-emerald-400 font-mono">
        <ArrowLeft className="size-3" /> Back to {hackathon.title}
      </Link>

      <div>
        <h1 className="text-2xl font-bold text-white">Register a team</h1>
        <p className="text-sm text-slate-400 mt-1">
          Leader: {profile?.full_name || user.email} · {profile?.college || hackathon.college}. Teammates must already be on CampusCoder with a valid name, email, and the same organization.
        </p>
      </div>

      <Card className="p-6 space-y-4 bg-slate-900/40 border-slate-800">
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="text-[11px] font-mono uppercase text-slate-400 block mb-1.5">Team name</label>
            <input
              className={inputClass}
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              required
              minLength={2}
              placeholder="e.g. ByteForge Hackers"
            />
          </div>
          <div>
            <label className="text-[11px] font-mono uppercase text-slate-400 block mb-1.5">Team size</label>
            <select
              className={inputClass}
              value={teamSize}
              onChange={(e) => {
                const next = Number(e.target.value);
                setTeamSize(next);
                setTeammates((prev) => prev.slice(0, Math.max(0, next - 1)));
              }}
            >
              {sizeOptions.map((n) => (
                <option key={n} value={n}>{n === 1 ? 'Solo (1)' : `Team of ${n}`}</option>
              ))}
            </select>
          </div>

          {needed > 0 && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Select {needed} teammate{needed === 1 ? '' : 's'} by CampusCoder email or name.
              </p>
              <div className="flex gap-2">
                <input
                  className={inputClass}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      search();
                    }
                  }}
                  placeholder="e.g. Priya or priya.patel@miet.ac.in"
                />
                <Button type="button" variant="secondary" onClick={search} isLoading={searching}>
                  <Search className="size-4" />
                </Button>
              </div>

              {results.length > 0 && (
                <ul className="space-y-1">
                  {results.map((s) => (
                    <li key={s.id} className="flex items-center justify-between rounded-lg border border-slate-800 px-3 py-2 text-sm bg-slate-950/50">
                      <span className="text-slate-200">{s.full_name} · <span className="text-slate-500 font-mono text-xs">{s.email}</span></span>
                      <Button type="button" size="sm" variant="ghost" onClick={() => addTeammate(s)} className="text-emerald-400 hover:text-emerald-300">
                        <UserPlus className="size-4 mr-1" /> Add
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {teammates.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-mono text-slate-400">Selected Teammates ({teammates.length}/{needed}):</p>
                  <ul className="space-y-1">
                    {teammates.map((s) => (
                      <li key={s.id} className="flex items-center justify-between rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-sm">
                        <span className="text-emerald-200 font-medium">{s.full_name} · <span className="text-emerald-400/70 font-mono text-xs">{s.email}</span></span>
                        <Button type="button" size="sm" variant="ghost" onClick={() => setTeammates((prev) => prev.filter((t) => t.id !== s.id))} className="text-red-400 hover:text-red-300">
                          <UserMinus className="size-4" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <Button type="submit" isLoading={submitting} className="w-full">
            Submit registration
          </Button>
        </form>
      </Card>
    </div>
  );
}
