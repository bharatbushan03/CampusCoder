'use client';

import React, { useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CampusScopeSelector } from '@/components/ui/CampusScopeSelector';
import { useAuth } from '@/lib/auth';
import type { Hackathon } from '@/types/hackathons';

function toLocalInput(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toIso(local: string) {
  if (!local) return null;
  const d = new Date(local);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function slugify(title: string) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 80);
}

type FormState = {
  title: string;
  slug: string;
  short_description: string;
  full_description: string;
  college: string;
  mode: 'online' | 'offline' | 'hybrid';
  min_team_size: number;
  max_team_size: number;
  registration_opens_at: string;
  registration_deadline: string;
  starts_at: string;
  ends_at: string;
  ps_release_at: string;
  banner_url: string;
  venue: string;
  prize_pool: string;
  rules: string;
  status: Hackathon['status'];
};

export default function HackathonForm({
  initial,
  submitting,
  onSubmit,
}: {
  initial?: Partial<Hackathon>;
  submitting: boolean;
  onSubmit: (payload: Record<string, unknown>) => Promise<void>;
}) {
  const { profile } = useAuth();
  const isGlobalAdmin = profile?.role === 'admin';
  const userCollege = profile?.college || 'MIET';

  const [slugTouched, setSlugTouched] = useState(Boolean(initial?.slug));
  const [form, setForm] = useState<FormState>({
    title: initial?.title || '',
    slug: initial?.slug || '',
    short_description: initial?.short_description || '',
    full_description: initial?.full_description || '',
    college: initial?.college || (isGlobalAdmin ? 'ALL' : userCollege),
    mode: initial?.mode || 'offline',
    min_team_size: initial?.min_team_size ?? 1,
    max_team_size: initial?.max_team_size ?? 2,
    registration_opens_at: toLocalInput(initial?.registration_opens_at),
    registration_deadline: toLocalInput(initial?.registration_deadline),
    starts_at: toLocalInput(initial?.starts_at),
    ends_at: toLocalInput(initial?.ends_at),
    ps_release_at: toLocalInput(initial?.ps_release_at),
    banner_url: initial?.banner_url || '',
    venue: initial?.venue || '',
    prize_pool: initial?.prize_pool || '',
    rules: initial?.rules || '',
    status: initial?.status || 'draft',
  });

  const teamHint = useMemo(() => {
    if (form.min_team_size === form.max_team_size) {
      return form.min_team_size === 1
        ? 'Solo only. Students will not pick teammates.'
        : `Fixed team of ${form.min_team_size}. Students must select ${form.min_team_size - 1} CampusCoder teammate(s).`;
    }
    return `Students choose a size from ${form.min_team_size} to ${form.max_team_size}. For size 2+, they must pick registered CampusCoder teammates from this campus.`;
  }, [form.min_team_size, form.max_team_size]);

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'title' && !slugTouched) {
        next.slug = slugify(String(value));
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit({
      title: form.title.trim(),
      slug: form.slug.trim(),
      short_description: form.short_description.trim() || null,
      full_description: form.full_description.trim() || null,
      college: isGlobalAdmin ? form.college : userCollege,
      mode: form.mode,
      min_team_size: Number(form.min_team_size),
      max_team_size: Number(form.max_team_size),
      registration_opens_at: toIso(form.registration_opens_at),
      registration_deadline: toIso(form.registration_deadline),
      starts_at: toIso(form.starts_at),
      ends_at: toIso(form.ends_at),
      ps_release_at: toIso(form.ps_release_at),
      banner_url: form.banner_url.trim() || null,
      venue: form.venue.trim() || null,
      prize_pool: form.prize_pool.trim() || null,
      rules: form.rules.trim() || null,
      status: form.status,
    });
  };

  const inputClass =
    'w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/50';
  const labelClass = 'text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1.5 block';

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Card className="p-6 space-y-4 bg-slate-900/40 border-slate-800">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={labelClass}>Title</label>
            <input className={inputClass} value={form.title} onChange={(e) => setField('title', e.target.value)} required placeholder="MIET Internal Hackathon 2026" />
          </div>
          <div>
            <label className={labelClass}>URL slug</label>
            <input
              className={inputClass}
              value={form.slug}
              onChange={(e) => {
                setSlugTouched(true);
                setField('slug', e.target.value);
              }}
              required
              placeholder="miet-internal-hackathon-2026"
            />
          </div>
          <div>
            <label className={labelClass}>Status</label>
            <select className={inputClass} value={form.status} onChange={(e) => setField('status', e.target.value as FormState['status'])}>
              <option value="draft">Draft (hidden)</option>
              <option value="published">Published (open to students)</option>
              <option value="closed">Closed</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass}>Short description</label>
            <input className={inputClass} value={form.short_description} onChange={(e) => setField('short_description', e.target.value)} maxLength={300} placeholder="24-hour campus build for MIET students" />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass}>Full description</label>
            <textarea className={`${inputClass} min-h-28`} value={form.full_description} onChange={(e) => setField('full_description', e.target.value)} />
          </div>
        </div>
      </Card>

      <Card className="p-6 space-y-4 bg-slate-900/40 border-slate-800">
        <h3 className="text-sm font-mono text-white">Campus, team size & schedule</h3>
        {isGlobalAdmin ? (
          <CampusScopeSelector value={form.college} onChange={(value) => setField('college', value)} />
        ) : (
          <p className="text-xs text-slate-400 font-mono">Scoped to your campus: {userCollege}</p>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className={labelClass}>Mode</label>
            <select className={inputClass} value={form.mode} onChange={(e) => setField('mode', e.target.value as FormState['mode'])}>
              <option value="offline">Offline</option>
              <option value="online">Online</option>
              <option value="hybrid">Hybrid</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>Min team size</label>
            <input type="number" min={1} max={10} className={inputClass} value={form.min_team_size} onChange={(e) => setField('min_team_size', Number(e.target.value))} />
          </div>
          <div>
            <label className={labelClass}>Max team size</label>
            <input type="number" min={1} max={10} className={inputClass} value={form.max_team_size} onChange={(e) => setField('max_team_size', Number(e.target.value))} />
          </div>
        </div>
        <p className="text-xs text-emerald-300/80">{teamHint}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass}>Starts at</label>
            <input type="datetime-local" required className={inputClass} value={form.starts_at} onChange={(e) => setField('starts_at', e.target.value)} />
          </div>
          <div>
            <label className={labelClass}>Ends at</label>
            <input type="datetime-local" required className={inputClass} value={form.ends_at} onChange={(e) => setField('ends_at', e.target.value)} />
          </div>
          <div>
            <label className={labelClass}>Registration opens</label>
            <input type="datetime-local" className={inputClass} value={form.registration_opens_at} onChange={(e) => setField('registration_opens_at', e.target.value)} />
          </div>
          <div>
            <label className={labelClass}>Registration deadline</label>
            <input type="datetime-local" className={inputClass} value={form.registration_deadline} onChange={(e) => setField('registration_deadline', e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass}>Problem statement release time</label>
            <input type="datetime-local" className={inputClass} value={form.ps_release_at} onChange={(e) => setField('ps_release_at', e.target.value)} />
            <p className="text-[11px] text-slate-500 mt-1">
              You can upload problem statements any time. Students only see them after this timestamp.
            </p>
          </div>
        </div>
      </Card>

      <Card className="p-6 space-y-4 bg-slate-900/40 border-slate-800">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass}>Venue</label>
            <input className={inputClass} value={form.venue} onChange={(e) => setField('venue', e.target.value)} placeholder="Main auditorium / Discord" />
          </div>
          <div>
            <label className={labelClass}>Prize pool</label>
            <input className={inputClass} value={form.prize_pool} onChange={(e) => setField('prize_pool', e.target.value)} placeholder="₹50,000 + internships" />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass}>Banner URL</label>
            <input className={inputClass} value={form.banner_url} onChange={(e) => setField('banner_url', e.target.value)} placeholder="https://" />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass}>Rules</label>
            <textarea className={`${inputClass} min-h-24`} value={form.rules} onChange={(e) => setField('rules', e.target.value)} />
          </div>
        </div>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" isLoading={submitting} className="font-mono">
          {initial?.id ? 'Save hackathon' : 'Create hackathon page'}
        </Button>
      </div>
    </form>
  );
}
