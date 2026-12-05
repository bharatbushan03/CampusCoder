'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Calendar,
  ChevronRight,
  Code2,
  Sparkles,
  Star,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toast } from 'sonner';

type TimelinePoint = { date: string; registrations: number; signups: number };

type AnalyticsPayload = {
  ok: boolean;
  summary: {
    totalStudents: number;
    totalEvents: number;
    totalRegistrations: number;
  };
  timeline: TimelinePoint[];
  recentRegistrations: {
    id: string;
    name: string;
    event: string;
    time: string;
  }[];
  recentSignups: {
    id: string;
    name: string;
    role: string;
    time: string;
  }[];
};

type ClubRow = {
  id: string;
  name: string;
  slug: string;
  membersCount?: number;
  organizersCount?: number;
  eventsCount?: number;
};

type EventRow = {
  id: string;
  title: string;
  date: string;
  mode?: string | null;
  event_type?: string | null;
  status?: string | null;
  created_at?: string | null;
};

const EMPTY_ANALYTICS: AnalyticsPayload = {
  ok: false,
  summary: { totalStudents: 0, totalEvents: 0, totalRegistrations: 0 },
  timeline: [],
  recentRegistrations: [],
  recentSignups: [],
};

const CARD = 'rounded-2xl border border-white/[0.06] bg-[#0c1220]';

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || 'there';
}

function formatDay(iso: string) {
  const date = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatLongDate(iso: string) {
  const date = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function recentDayLabels(count: number) {
  if (count <= 0) return [];
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (count - 1));
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  });
}

function timeAgo(iso: string) {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return '';
  const minutes = Math.max(0, Math.round((Date.now() - time) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function percentChange(current: number, previous: number) {
  if (previous === 0) return current === 0 ? 0 : 100;
  return Math.round(((current - previous) / previous) * 100);
}

function splitSeries(values: number[]) {
  const mid = Math.floor(values.length / 2);
  const previous = values.slice(0, mid).reduce((sum, value) => sum + value, 0);
  const current = values.slice(mid).reduce((sum, value) => sum + value, 0);
  return percentChange(current, previous);
}

function dailyCounts(dates: Array<string | null | undefined>, days: number) {
  const buckets = Array.from({ length: days }, () => 0);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  dates.forEach((value) => {
    if (!value) return;
    const time = new Date(value.includes('T') ? value : `${value.slice(0, 10)}T00:00:00`);
    if (Number.isNaN(time.getTime())) return;
    const index = Math.floor((time.getTime() - start.getTime()) / 86400000);
    if (index >= 0 && index < days) buckets[index] += 1;
  });
  return buckets;
}

function niceMax(value: number) {
  if (value <= 4) return 4;
  const power = 10 ** Math.floor(Math.log10(value));
  const normalized = value / power;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return step * power;
}

function formatTick(value: number) {
  if (value >= 1000) {
    const compact = value / 1000;
    return `${Number.isInteger(compact) ? compact : compact.toFixed(1)}k`;
  }
  return String(Math.round(value));
}

function linePath(values: number[], width: number, height: number, max: number) {
  if (values.length === 0) return '';
  const step = values.length === 1 ? 0 : width / (values.length - 1);
  return values
    .map((value, index) => {
      const x = index * step;
      const y = height - (value / max) * (height - 12) - 6;
      return `${index === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(' ');
}

function chartX(index: number, count: number, width: number) {
  if (count <= 1) return width / 2;
  return (index / (count - 1)) * width;
}

function chartY(value: number, height: number, max: number) {
  return height - (value / max) * (height - 12) - 6;
}

function pointImpact(current: number, previous: number | undefined) {
  if (previous === undefined) return null;
  return { delta: current - previous, pct: percentChange(current, previous) };
}

function hoverIndexFromEvent(event: React.MouseEvent<SVGSVGElement>, count: number) {
  if (count <= 1) return 0;
  const bounds = event.currentTarget.getBoundingClientRect();
  const ratio = bounds.width === 0 ? 0 : (event.clientX - bounds.left) / bounds.width;
  return Math.max(0, Math.min(count - 1, Math.round(ratio * (count - 1))));
}

function ImpactLine({ current, previous, trend }: { current: number; previous: number | undefined; trend: boolean }) {
  if (!trend) return null;
  const impact = pointImpact(current, previous);
  if (!impact) return <span className="text-[11px] text-slate-500">No earlier point</span>;
  const up = impact.delta >= 0;
  return (
    <span className={`text-[11px] font-semibold ${up ? 'text-emerald-300' : 'text-rose-300'}`}>
      {up ? '↑' : '↓'} {impact.delta > 0 ? '+' : ''}
      {impact.delta} ({impact.pct > 0 ? '+' : ''}
      {impact.pct}%)
    </span>
  );
}

function Sparkline({
  values,
  labels,
  color,
  trend = true,
}: {
  values: number[];
  labels?: string[];
  color: string;
  trend?: boolean;
}) {
  const width = 92;
  const height = 36;
  const points = values.length ? values : [0];
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...points, 1);
  const line = linePath(points, width, height, max);
  const area = `${line} L ${width} ${height} L 0 ${height} Z`;
  const active = hover === null ? undefined : points[hover];

  return (
    <div className="relative shrink-0">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-9 w-24 cursor-crosshair"
        onMouseMove={(event) => {
          const index = hoverIndexFromEvent(event, points.length);
          setHover((current) => (current === index ? current : index));
        }}
        onMouseLeave={() => setHover(null)}
        role="img"
        aria-label="Trend"
      >
        <path d={area} fill={color} opacity="0.16" />
        <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {hover !== null && (
          <circle cx={chartX(hover, points.length, width)} cy={chartY(points[hover] || 0, height, max)} r="3" fill={color} />
        )}
        <rect x="0" y="0" width={width} height={height} fill="transparent" />
      </svg>
      {hover !== null && active !== undefined && (
        <div className="pointer-events-none absolute bottom-full right-0 z-30 mb-2 w-40 rounded-xl border border-white/10 bg-[#0c1424] p-2.5 shadow-2xl">
          <p className="text-[11px] text-slate-400">{labels?.[hover] || `Point ${hover + 1}`}</p>
          <p className="mt-0.5 text-sm font-semibold text-white">{active.toLocaleString()}</p>
          <ImpactLine current={active} previous={hover > 0 ? points[hover - 1] : undefined} trend={trend} />
        </div>
      )}
    </div>
  );
}

function AreaChart({
  labels,
  series,
}: {
  labels: string[];
  series: { name: string; color: string; values: number[] }[];
}) {
  const width = 640;
  const height = 220;
  const count = Math.max(labels.length, ...series.map((item) => item.values.length), 1);
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(1, ...series.flatMap((item) => item.values)));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(max * ratio));
  const labelIndexes = count <= 1 ? [0] : [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(ratio * (count - 1)));
  const hoverX = hover === null ? 0 : chartX(hover, count, width);
  const placeLeft = hover !== null && hover / Math.max(count - 1, 1) > 0.62;
  const hoveredTotal = hover === null ? 0 : series.reduce((sum, item) => sum + (item.values[hover] || 0), 0);
  const previousTotal = hover !== null && hover > 0 ? series.reduce((sum, item) => sum + (item.values[hover - 1] || 0), 0) : undefined;

  return (
    <div>
      <div className="flex gap-3">
        <div className="flex h-[220px] flex-col justify-between py-1 text-[11px] text-slate-500">
          {[...ticks].reverse().map((tick, index) => (
            <span key={`${tick}-${index}`}>{formatTick(tick)}</span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-[220px] w-full cursor-crosshair"
            onMouseMove={(event) => {
              const index = hoverIndexFromEvent(event, count);
              setHover((current) => (current === index ? current : index));
            }}
            onMouseLeave={() => setHover(null)}
            role="img"
            aria-label="Platform analytics chart"
          >
            {ticks.map((tick, index) => {
              const y = chartY(tick, height, max);
              return <line key={`${tick}-${index}`} x1="0" x2={width} y1={y} y2={y} stroke="rgba(148,163,184,0.12)" />;
            })}
            {series.map((item) => {
              const line = linePath(item.values, width, height, max);
              const area = `${line} L ${width} ${height} L 0 ${height} Z`;
              return (
                <g key={item.name}>
                  <path d={area} fill={item.color} opacity="0.14" />
                  <path d={line} fill="none" stroke={item.color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                </g>
              );
            })}
            {hover !== null && (
              <g>
                <line x1={hoverX} x2={hoverX} y1="0" y2={height} stroke="rgba(226,232,240,0.35)" strokeDasharray="3 3" />
                {series.map((item) => (
                  <circle
                    key={item.name}
                    cx={hoverX}
                    cy={chartY(item.values[hover] || 0, height, max)}
                    r="4.5"
                    fill="#0c1424"
                    stroke={item.color}
                    strokeWidth="2.5"
                  />
                ))}
              </g>
            )}
            <rect x="0" y="0" width={width} height={height} fill="transparent" />
          </svg>
          {hover !== null && (
            <div
              className="pointer-events-none absolute top-2 z-20 w-56 rounded-xl border border-white/10 bg-[#0c1424]/95 p-3 shadow-2xl backdrop-blur-md"
              style={{
                left: `${(hoverX / width) * 100}%`,
                transform: placeLeft ? 'translate(calc(-100% - 10px), 0)' : 'translate(10px, 0)',
              }}
              role="tooltip"
            >
              <p className="text-xs font-semibold text-white">{labels[hover] ? formatDay(labels[hover]) : `Day ${hover + 1}`}</p>
              <p className="text-[10px] uppercase tracking-wide text-slate-500">Change vs previous day</p>
              <ul className="mt-2 space-y-1.5">
                {series.map((item) => {
                  const value = item.values[hover] || 0;
                  return (
                    <li key={item.name} className="flex items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-slate-300">
                        <span className="size-2 shrink-0 rounded-full" style={{ background: item.color }} />
                        <span className="truncate">{item.name}</span>
                      </span>
                      <span className="text-right">
                        <span className="block text-xs font-semibold text-white">{value.toLocaleString()}</span>
                        <ImpactLine current={value} previous={hover > 0 ? item.values[hover - 1] : undefined} trend />
                      </span>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2">
                <span className="text-[11px] text-slate-400">Combined impact</span>
                <span className="text-right">
                  <span className="block text-xs font-semibold text-white">{hoveredTotal.toLocaleString()}</span>
                  <ImpactLine current={hoveredTotal} previous={previousTotal} trend />
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="mt-2 flex justify-between pl-8 text-[11px] text-slate-500">
        {labelIndexes.map((index) => (
          <span key={`${labels[index]}-${index}`}>{labels[index] ? formatDay(labels[index]) : ''}</span>
        ))}
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  delta,
  color,
  icon: Icon,
  series,
  labels,
  trend = true,
}: {
  label: string;
  value: number;
  delta: number;
  color: string;
  icon: React.ComponentType<{ className?: string }>;
  series: number[];
  labels?: string[];
  trend?: boolean;
}) {
  const positive = delta >= 0;
  return (
    <article className={`${CARD} relative z-0 flex items-center justify-between gap-3 p-4 hover:z-20`}>
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl" style={{ background: `${color}22`, color }}>
          <Icon className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="text-xs text-slate-400">{label}</p>
          <p className="mt-0.5 text-2xl font-bold tracking-tight text-white">{value.toLocaleString()}</p>
          <p className={`text-xs font-semibold ${positive ? 'text-emerald-400' : 'text-rose-400'}`}>
            {positive ? '↑' : '↓'} {positive ? '+' : ''}
            {delta}%
          </p>
        </div>
      </div>
      <Sparkline values={series} labels={labels} color={color} trend={trend} />
    </article>
  );
}

function DashboardHero() {
  return (
    <div className="relative hidden h-40 w-[320px] shrink-0 xl:block" aria-hidden>
      <div className="absolute right-4 top-6 h-36 w-56 rounded-full bg-emerald-400/20 blur-3xl" />
      <svg viewBox="0 0 320 160" className="absolute inset-0 h-full w-full">
        <path d="M40 130 C90 40, 220 20, 300 90" fill="none" stroke="rgba(16,185,129,0.35)" strokeWidth="18" strokeLinecap="round" />
        <rect x="92" y="46" width="150" height="92" rx="12" fill="#0b1220" stroke="#1f8f73" strokeWidth="3" />
        <rect x="102" y="56" width="130" height="68" rx="6" fill="#07140f" />
        <path d="M114 78 h28 M114 90 h46 M114 102 h20" stroke="#34d399" strokeWidth="4" strokeLinecap="round" />
        <path d="M168 74 l10 10 -10 10" fill="none" stroke="#34d399" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M78 138 h176" stroke="#134e43" strokeWidth="8" strokeLinecap="round" />
      </svg>
      <span className="absolute left-6 top-4 flex size-10 items-center justify-center rounded-xl border border-white/10 bg-[#102033]/90 text-sky-300 shadow-lg">
        <Users className="size-4" />
      </span>
      <span className="absolute right-2 top-2 flex size-10 items-center justify-center rounded-xl border border-white/10 bg-[#102033]/90 text-violet-300 shadow-lg">
        <Calendar className="size-4" />
      </span>
      <span className="absolute bottom-3 right-8 flex size-10 items-center justify-center rounded-xl border border-white/10 bg-[#102033]/90 text-amber-300 shadow-lg">
        <Sparkles className="size-4" />
      </span>
    </div>
  );
}

const activityTones = {
  emerald: 'bg-emerald-500/15 text-emerald-300',
  sky: 'bg-sky-500/15 text-sky-300',
  violet: 'bg-violet-500/15 text-violet-300',
  rose: 'bg-rose-500/15 text-rose-300',
  amber: 'bg-amber-500/15 text-amber-300',
} as const;

const eventAccents = [
  { wrap: 'bg-emerald-500/15 text-emerald-300', icon: Code2 },
  { wrap: 'bg-violet-500/15 text-violet-300', icon: Calendar },
  { wrap: 'bg-amber-500/15 text-amber-300', icon: Trophy },
];

const communityColors = ['#34d399', '#38bdf8', '#a78bfa'];

export default function AdminDashboardPage() {
  const { profile, user } = useAuth();
  const isOrganizer = profile?.role === 'organizer';
  const [loading, setLoading] = useState(true);
  const [analytics, setAnalytics] = useState<AnalyticsPayload>(EMPTY_ANALYTICS);
  const [clubs, setClubs] = useState<ClubRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);

  const load = useCallback(async () => {
    const [analyticsResult, clubsResult, eventsResult] = await Promise.allSettled([
      api<AnalyticsPayload>('/admin/analytics'),
      api<{ ok: boolean; clubs: ClubRow[] }>('/clubs/admin/all'),
      api<{ ok: boolean; events: EventRow[] }>('/admin/events'),
    ]);

    if (analyticsResult.status === 'fulfilled') {
      setAnalytics(analyticsResult.value);
    } else {
      toast.error('Could not load dashboard analytics');
      setAnalytics(EMPTY_ANALYTICS);
    }
    if (clubsResult.status === 'fulfilled') setClubs(clubsResult.value.clubs || []);
    if (eventsResult.status === 'fulfilled') setEvents(eventsResult.value.events || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const displayName = profile?.full_name || user?.email?.split('@')[0] || 'there';
  const summary = analytics.summary;
  const timeline = analytics.timeline;

  const registrationSeries = timeline.map((point) => point.registrations);
  const signupSeries = timeline.map((point) => point.signups);
  const eventSeries = useMemo(() => dailyCounts(events.map((event) => event.created_at || event.date), timeline.length || 30), [events, timeline.length]);
  const scheduledSeries = useMemo(() => {
    const byDate = new Map(timeline.map((point) => [point.date, 0]));
    events.forEach((event) => {
      const key = event.date?.slice(0, 10);
      if (key && byDate.has(key)) byDate.set(key, (byDate.get(key) || 0) + 1);
    });
    return timeline.map((point) => byDate.get(point.date) || 0);
  }, [events, timeline]);

  const upcoming = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return events
      .filter((event) => event.status !== 'cancelled' && event.date && new Date(`${event.date.slice(0, 10)}T00:00:00`) >= start)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 3);
  }, [events]);

  const communities = useMemo(() => {
    const scored = clubs.map((club) => ({
      ...club,
      score: club.membersCount || club.eventsCount || club.organizersCount || 0,
      unit: (club.membersCount || 0) > 0 ? 'members' : (club.eventsCount || 0) > 0 ? 'events' : 'organizers',
    }));
    return scored.sort((a, b) => b.score - a.score).slice(0, 3);
  }, [clubs]);

  const activity = useMemo(() => {
    const items = [
      ...analytics.recentRegistrations.map((item) => ({
        id: `reg-${item.id}`,
        label: `New registration: ${item.event}`,
        time: item.time,
        tone: 'sky' as const,
      })),
      ...analytics.recentSignups.map((item) => ({
        id: `user-${item.id}`,
        label: item.role === 'student' ? `New user joined: ${item.name}` : `New ${item.role} joined: ${item.name}`,
        time: item.time,
        tone: item.role === 'organizer' ? ('violet' as const) : ('emerald' as const),
      })),
    ];
    return items
      .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
      .slice(0, 5);
  }, [analytics]);

  const activityTonesCycle = ['emerald', 'sky', 'violet', 'rose', 'amber'] as const;
  const communityMax = Math.max(...communities.map((club) => club.score), 1);

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="h-28 animate-pulse rounded-2xl bg-white/[0.04]" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-28 animate-pulse rounded-2xl bg-white/[0.04]" />
          ))}
        </div>
        <div className="grid gap-4 xl:grid-cols-5">
          <div className="h-80 animate-pulse rounded-2xl bg-white/[0.04] xl:col-span-3" />
          <div className="h-80 animate-pulse rounded-2xl bg-white/[0.04] xl:col-span-2" />
        </div>
      </div>
    );
  }

  return (
    <div className="relative space-y-5">
      <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-80 rounded-full bg-emerald-500/10 blur-3xl" />

      <header className="relative flex items-start justify-between gap-6">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 text-xs text-slate-300">
            <span className="size-1.5 rounded-full bg-emerald-400" />
            Welcome back, {firstName(displayName)}! <span aria-hidden>👋</span>
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-[2.15rem]">
            {isOrganizer ? profile?.club?.name || 'Chapter' : 'CampusCoder'}{' '}
            <span className="text-emerald-400">{isOrganizer ? 'Dashboard' : 'Admin Dashboard'}</span>
          </h1>
          <p className="mt-2 max-w-xl text-sm text-slate-400">
            Manage communities, track events and monitor student engagement across your campus.
          </p>
        </div>
        <DashboardHero />
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Students"
          value={summary.totalStudents}
          delta={splitSeries(signupSeries)}
          color="#34d399"
          icon={Users}
          series={signupSeries}
          labels={timeline.map((point) => formatDay(point.date))}
        />
        <StatCard
          label="Total Events"
          value={summary.totalEvents}
          delta={splitSeries(eventSeries)}
          color="#38bdf8"
          icon={Calendar}
          series={eventSeries}
          labels={recentDayLabels(eventSeries.length)}
        />
        <StatCard
          label="Communities"
          value={clubs.length}
          delta={0}
          color="#a78bfa"
          icon={Trophy}
          series={communities.map((club) => club.score)}
          labels={communities.map((club) => club.name)}
          trend={false}
        />
        <StatCard
          label="Active Registrations"
          value={summary.totalRegistrations}
          delta={splitSeries(registrationSeries)}
          color="#fbbf24"
          icon={Star}
          series={registrationSeries}
          labels={timeline.map((point) => formatDay(point.date))}
        />
      </section>

      <section className="grid gap-4 xl:grid-cols-5">
        <article className={`${CARD} p-5 xl:col-span-3`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <span className="flex size-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-300">
                <BarGlyph />
              </span>
              Platform Analytics
            </h2>
            <div className="flex flex-wrap items-center gap-3">
              <Legend color="#34d399" label="Event Registrations" />
              <Legend color="#38bdf8" label="New Members" />
              <Legend color="#a78bfa" label="Events" />
              <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 text-[11px] text-slate-300">
              Last {timeline.length || 30} days
            </span>
            </div>
          </div>
          {timeline.length === 0 ? (
            <p className="py-16 text-center text-sm text-slate-500">Analytics will appear after the first registrations and signups.</p>
          ) : (
            <AreaChart
              labels={timeline.map((point) => point.date)}
              series={[
                { name: 'Event Registrations', color: '#34d399', values: registrationSeries },
                { name: 'New Members', color: '#38bdf8', values: signupSeries },
                { name: 'Events', color: '#a78bfa', values: scheduledSeries },
              ]}
            />
          )}
        </article>

        <article className={`${CARD} p-5 xl:col-span-2`}>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Zap className="size-4 text-amber-300" />
              Recent Activity
            </h2>
            <Link href="/admin/registrations" className="text-xs font-medium text-emerald-400 hover:text-emerald-300">
              View All →
            </Link>
          </div>
          {activity.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No activity yet. Registrations and signups will show up here.</p>
          ) : (
            <ul className="divide-y divide-white/[0.04]">
              {activity.map((item, index) => {
                const tone = activityTones[activityTonesCycle[index] || 'emerald'];
                return (
                  <li key={item.id} className="flex items-center gap-3 py-3">
                    <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${tone}`}>
                      <Users className="size-4" />
                    </span>
                    <p className="min-w-0 flex-1 truncate text-sm text-slate-200">{item.label}</p>
                    <span className="shrink-0 text-[11px] text-slate-500">{timeAgo(item.time)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </article>
      </section>

      <section className="grid gap-4 xl:grid-cols-5">
        <article className={`${CARD} p-5 xl:col-span-3`}>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Calendar className="size-4 text-sky-300" />
              Upcoming Events
            </h2>
            <Link href="/admin/events" className="text-xs font-medium text-emerald-400 hover:text-emerald-300">
              View All →
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">No upcoming events. Publish one from All Events.</p>
          ) : (
            <div className="grid gap-3 lg:grid-cols-3">
              {upcoming.map((event, index) => {
                const accent = eventAccents[index % eventAccents.length];
                const Icon = accent.icon;
                const place = event.mode?.toLowerCase() === 'offline' ? 'On campus' : event.mode?.toLowerCase() === 'hybrid' ? 'Hybrid' : 'Online';
                return (
                  <Link
                    key={event.id}
                    href={`/admin/events/${event.id}`}
                    className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-[#101826] p-3 transition-colors hover:border-emerald-500/30"
                  >
                    <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${accent.wrap}`}>
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-white">{event.title}</span>
                      <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                        {formatLongDate(event.date)} · {place}
                      </span>
                      <span className="mt-1 inline-flex rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                        Upcoming
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-slate-500" />
                  </Link>
                );
              })}
            </div>
          )}
        </article>

        <article className={`${CARD} p-5 xl:col-span-2`}>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Trophy className="size-4 text-emerald-300" />
              Top Communities
            </h2>
            <Link href={isOrganizer ? '/admin/clubs' : '/admin/campuses'} className="text-xs font-medium text-emerald-400 hover:text-emerald-300">
              View All →
            </Link>
          </div>
          {communities.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">No communities yet.</p>
          ) : (
            <ul className="space-y-4">
              {communities.map((club, index) => (
                <li key={club.id}>
                  <div className="mb-1.5 flex items-center gap-3">
                    <span
                      className="flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-[#07140f]"
                      style={{ background: communityColors[index % communityColors.length] }}
                    >
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-white">{club.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {club.score.toLocaleString()} {club.unit}
                      </p>
                    </div>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(8, Math.round((club.score / communityMax) * 100))}%`,
                        background: communityColors[index % communityColors.length],
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
      <span className="size-2 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}

function BarGlyph() {
  return (
    <svg viewBox="0 0 16 16" className="size-3.5" fill="currentColor" aria-hidden>
      <rect x="1" y="8" width="3" height="7" rx="1" />
      <rect x="6.5" y="4" width="3" height="11" rx="1" />
      <rect x="12" y="1" width="3" height="14" rx="1" />
    </svg>
  );
}
