'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BarChart3,
  Calendar,
  ClipboardList,
  Download,
  Trophy,
  Users,
  UsersRound,
  Zap,
} from 'lucide-react';
import { api } from '@/lib/api';
import { toast } from 'sonner';

type RangeDays = 7 | 30 | 90 | 365;

type AnalyticsPayload = {
  ok: boolean;
  summary: {
    totalStudents: number;
    totalEvents: number;
    totalRegistrations: number;
    activeCommunities?: number;
  };
  changes?: {
    students: number;
    events: number;
    communities: number;
    registrations: number;
  };
  rangeDays: number;
  timeline: { date: string; registrations: number; signups: number; events: number }[];
  eventsByType: { type: string; count: number }[];
  eventsByStatus: { status: string; count: number }[];
  topEvents: { event: string; count: number; attended: number; rate: number }[];
  topColleges: { college: string; count: number }[];
  preferredLanguages: { language: string; count: number }[];
  recentRegistrations?: { id: string; name: string; event: string; time: string }[];
  recentSignups?: { id: string; name: string; role: string; time: string }[];
};

type ClubRow = {
  id: string;
  name: string;
  membersCount?: number;
  organizersCount?: number;
  eventsCount?: number;
};

type EventRow = {
  id: string;
  title: string;
  date: string;
  mode?: string | null;
  status?: string | null;
  start_time?: string | null;
  created_at?: string | null;
};

const RANGES: { id: RangeDays; label: string }[] = [
  { id: 7, label: '7D' },
  { id: 30, label: '30D' },
  { id: 90, label: '90D' },
  { id: 365, label: '1Y' },
];

const CARD = 'rounded-2xl border border-white/[0.06] bg-[#0c1220]';
const SLICE_COLORS = ['#34d399', '#38bdf8', '#a78bfa', '#fb923c'];

function formatDay(iso: string) {
  const date = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatClock(value?: string | null) {
  if (!value) return '';
  const [hourText, minuteText] = value.split(':');
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (Number.isNaN(hour)) return value;
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 || 12;
  return `${hour12}:${String(Number.isNaN(minute) ? 0 : minute).padStart(2, '0')} ${suffix}`;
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

function chartX(index: number, count: number, width: number) {
  if (count <= 1) return width / 2;
  return (index / (count - 1)) * width;
}

function chartY(value: number, height: number, max: number) {
  return height - (value / max) * (height - 16) - 8;
}

function linePath(values: number[], width: number, height: number, max: number) {
  if (values.length === 0) return '';
  return values
    .map((value, index) => {
      const x = chartX(index, values.length, width);
      const y = chartY(value, height, max);
      return `${index === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(' ');
}

function hoverIndex(event: React.MouseEvent<SVGSVGElement>, count: number) {
  if (count <= 1) return 0;
  const bounds = event.currentTarget.getBoundingClientRect();
  const ratio = bounds.width === 0 ? 0 : (event.clientX - bounds.left) / bounds.width;
  return Math.max(0, Math.min(count - 1, Math.round(ratio * (count - 1))));
}

function changeLabel(value: number) {
  const up = value >= 0;
  return (
    <span className={`text-xs font-semibold ${up ? 'text-emerald-400' : 'text-rose-400'}`}>
      {up ? '↑' : '↓'} {up ? '+' : ''}
      {value}%
    </span>
  );
}

function StatCard({
  label,
  value,
  change,
  color,
  icon: Icon,
}: {
  label: string;
  value: number;
  change: number;
  color: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
}) {
  return (
    <article className={`${CARD} relative overflow-hidden p-4`}>
      <Icon className="pointer-events-none absolute -right-2 bottom-1 size-16 opacity-[0.07]" style={{ color }} />
      <div className="flex items-center gap-2.5">
        <span className="flex size-9 items-center justify-center rounded-xl" style={{ background: `${color}22`, color }}>
          <Icon className="size-4" />
        </span>
        <p className="text-xs text-slate-400">{label}</p>
      </div>
      <p className="mt-3 text-2xl font-bold tracking-tight text-white">{value.toLocaleString()}</p>
      <div className="mt-1">{changeLabel(change)}</div>
    </article>
  );
}

function EngagementChart({
  labels,
  series,
}: {
  labels: string[];
  series: { name: string; color: string; values: number[] }[];
}) {
  const width = 640;
  const height = 230;
  const count = Math.max(labels.length, 1);
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(1, ...series.flatMap((item) => item.values)));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(max * ratio));
  const labelIndexes = count <= 1 ? [0] : [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round((count - 1) * ratio));
  const dotStep = Math.max(1, Math.round(count / 8));
  const hoverX = hover === null ? 0 : chartX(hover, count, width);
  const placeLeft = hover !== null && hover / Math.max(count - 1, 1) > 0.62;

  return (
    <div>
      <div className="flex gap-3">
        <div className="flex h-[230px] flex-col justify-between text-[11px] text-slate-500">
          {[...ticks].reverse().map((tick, index) => (
            <span key={`${tick}-${index}`}>{formatTick(tick)}</span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-[230px] w-full cursor-crosshair"
            onMouseMove={(event) => {
              const index = hoverIndex(event, count);
              setHover((current) => (current === index ? current : index));
            }}
            onMouseLeave={() => setHover(null)}
          >
            {ticks.map((tick, index) => (
              <line key={`${tick}-${index}`} x1="0" x2={width} y1={chartY(tick, height, max)} y2={chartY(tick, height, max)} stroke="rgba(148,163,184,0.12)" />
            ))}
            {series.map((item) => {
              const line = linePath(item.values, width, height, max);
              return (
                <g key={item.name}>
                  <path d={`${line} L ${width} ${height} L 0 ${height} Z`} fill={item.color} opacity="0.16" />
                  <path d={line} fill="none" stroke={item.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                  {item.values.map((value, index) =>
                    index % dotStep === 0 || index === item.values.length - 1 ? (
                      <circle key={`${item.name}-${index}`} cx={chartX(index, count, width)} cy={chartY(value, height, max)} r="3.5" fill={item.color} />
                    ) : null
                  )}
                </g>
              );
            })}
            {hover !== null && (
              <g>
                <line x1={hoverX} x2={hoverX} y1="0" y2={height} stroke="rgba(226,232,240,0.35)" strokeDasharray="3 3" />
                {series.map((item) => (
                  <circle key={item.name} cx={hoverX} cy={chartY(item.values[hover] || 0, height, max)} r="5" fill="#0c1424" stroke={item.color} strokeWidth="2.5" />
                ))}
              </g>
            )}
            <rect width={width} height={height} fill="transparent" />
          </svg>
          {hover !== null && (
            <div
              className="pointer-events-none absolute top-2 z-20 w-52 rounded-xl border border-white/10 bg-[#0c1424]/95 p-3 shadow-2xl"
              style={{ left: `${(hoverX / width) * 100}%`, transform: placeLeft ? 'translate(calc(-100% - 10px), 0)' : 'translate(10px, 0)' }}
            >
              <p className="text-xs font-semibold text-white">{labels[hover] ? formatDay(labels[hover]) : `Day ${hover + 1}`}</p>
              <ul className="mt-2 space-y-1.5">
                {series.map((item) => {
                  const value = item.values[hover] || 0;
                  const previous = hover > 0 ? item.values[hover - 1] || 0 : undefined;
                  const delta = previous === undefined ? null : value - previous;
                  return (
                    <li key={item.name} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="flex items-center gap-1.5 text-slate-300">
                        <span className="size-2 rounded-full" style={{ background: item.color }} />
                        {item.name}
                      </span>
                      <span className="text-right">
                        <span className="block font-semibold text-white">{value.toLocaleString()}</span>
                        {delta !== null && (
                          <span className={delta >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                            {delta >= 0 ? '+' : ''}
                            {delta} vs prior day
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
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

function MixDonut({ rows }: { rows: { label: string; count: number }[] }) {
  const sorted = rows.filter((row) => row.count > 0).sort((a, b) => b.count - a.count);
  const top = sorted.slice(0, 3);
  const other = sorted.slice(3).reduce((sum, row) => sum + row.count, 0);
  const slices = [
    ...top.map((row, index) => ({ ...row, color: SLICE_COLORS[index] })),
    ...(other > 0 ? [{ label: 'Others', count: other, color: SLICE_COLORS[3] }] : []),
  ];
  const total = slices.reduce((sum, slice) => sum + slice.count, 0);
  const largest = slices.reduce((best, slice) => (slice.count > best.count ? slice : best), slices[0]);
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let cursor = 0;

  if (!total || !largest) {
    return <p className="py-16 text-center text-sm text-slate-500">No event mix recorded yet.</p>;
  }

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <svg viewBox="0 0 160 160" className="size-44 shrink-0">
        <circle cx="80" cy="80" r={radius} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="16" />
        {slices.map((slice) => {
          const length = (slice.count / total) * circumference;
          const node = (
            <circle
              key={slice.label}
              cx="80"
              cy="80"
              r={radius}
              fill="none"
              stroke={slice.color}
              strokeWidth="16"
              strokeDasharray={`${length} ${circumference - length}`}
              strokeDashoffset={-cursor}
              transform="rotate(-90 80 80)"
            />
          );
          cursor += length;
          return node;
        })}
        <text x="80" y="76" textAnchor="middle" fill="white" fontSize="22" fontWeight="700">
          {Math.round((largest.count / total) * 100)}%
        </text>
        <text x="80" y="96" textAnchor="middle" fill="#94a3b8" fontSize="11">
          {largest.label.length > 14 ? `${largest.label.slice(0, 13)}…` : largest.label}
        </text>
      </svg>
      <ul className="w-full space-y-2.5">
        {slices.map((slice) => (
          <li key={slice.label} className="flex items-center justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-center gap-2 text-slate-300">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: slice.color }} />
              <span className="truncate">{slice.label}</span>
            </span>
            <span className="font-semibold text-white">{Math.round((slice.count / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function AdminAnalyticsPage() {
  const [range, setRange] = useState<RangeDays>(30);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [clubs, setClubs] = useState<ClubRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);

  const load = useCallback(async (days: RangeDays) => {
    try {
      const [analytics, clubRes, eventRes] = await Promise.all([
        api<AnalyticsPayload>(`/admin/analytics?days=${days}`),
        api<{ ok: boolean; clubs: ClubRow[] }>('/clubs/admin/all'),
        api<{ ok: boolean; events: EventRow[] }>('/admin/events'),
      ]);
      setData(analytics);
      setClubs(clubRes.clubs || []);
      setEvents(eventRes.events || []);
    } catch (error) {
      console.error('Analytics load error:', error);
      toast.error('Failed to load analytics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(range);
  }, [load, range]);

  const exportReport = () => {
    if (!data) return;
    const rows = [
      ['Metric', 'Value', `Change vs previous ${range} days`],
      ['Total Students', String(data.summary.totalStudents), `${data.changes?.students ?? 0}%`],
      ['Total Events', String(data.summary.totalEvents), `${data.changes?.events ?? 0}%`],
      ['Active Communities', String(data.summary.activeCommunities), `${data.changes?.communities ?? 0}%`],
      ['Total Registrations', String(data.summary.totalRegistrations), `${data.changes?.registrations ?? 0}%`],
      [],
      ['Date', 'Students', 'Events', 'Registrations'],
      ...data.timeline.map((point) => [point.date, String(point.signups), String(point.events || 0), String(point.registrations)]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const link = document.createElement('a');
    link.href = `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;
    link.download = `campuscoder-analytics-${range}d.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast.success('Analytics report exported');
  };

  const communities = useMemo(() => {
    return clubs
      .map((club) => ({
        ...club,
        score: club.membersCount || club.eventsCount || club.organizersCount || 0,
        unit: (club.membersCount || 0) > 0 ? 'members' : (club.eventsCount || 0) > 0 ? 'events' : 'organizers',
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
  }, [clubs]);

  const upcoming = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return events
      .filter((event) => event.status !== 'cancelled' && event.date && new Date(`${event.date.slice(0, 10)}T00:00:00`) >= start)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 3);
  }, [events]);

  const activity = useMemo(() => {
    if (!data) return [];
    const items = [
      ...(data.recentRegistrations ?? []).map((item) => ({
        id: `reg-${item.id}`,
        label: `New registration for ${item.event}`,
        time: item.time,
        color: '#34d399',
      })),
      ...(data.recentSignups ?? []).map((item) => ({
        id: `user-${item.id}`,
        label: item.role === 'organizer' ? `New organizer joined: ${item.name}` : `New user joined: ${item.name}`,
        time: item.time,
        color: item.role === 'organizer' ? '#a78bfa' : '#38bdf8',
      })),
      ...events.slice(0, 4).map((event) => ({
        id: `event-${event.id}`,
        label: `New event created: ${event.title}`,
        time: event.created_at || event.date,
        color: '#fb923c',
      })),
    ];
    return items
      .filter((item) => item.time)
      .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
      .slice(0, 4);
  }, [data, events]);

  const mixRows = useMemo(() => {
    if (!data) return [];
    if ((data.eventsByType || []).length > 0) return data.eventsByType.map((row) => ({ label: row.type, count: row.count }));
    return (data.eventsByStatus || []).map((row) => ({ label: row.status, count: row.count }));
  }, [data]);

  if (loading || !data) {
    return (
      <div className="space-y-5">
        <div className="h-16 animate-pulse rounded-2xl bg-white/[0.04]" />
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

  const communityMax = Math.max(...communities.map((club) => club.score), 1);
  const barColors = ['#34d399', '#38bdf8', '#a78bfa'];

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
            <BarChart3 className="size-6 text-emerald-400" />
            Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-400">Track real-time performance, monitor engagement and discover insights.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-white/[0.06] bg-[#0c1220] p-1">
            {RANGES.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setRange(item.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  range === item.id ? 'bg-emerald-500 text-[#042016]' : 'text-slate-400 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={exportReport}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/15"
          >
            <Download className="size-3.5" />
            Export Report
          </button>
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Students" value={data.summary.totalStudents} change={data.changes?.students ?? 0} color="#34d399" icon={Users} />
        <StatCard label="Total Events" value={data.summary.totalEvents} change={data.changes?.events ?? 0} color="#38bdf8" icon={Calendar} />
        <StatCard label="Active Communities" value={data.summary.activeCommunities || clubs.length} change={data.changes?.communities ?? 0} color="#a78bfa" icon={UsersRound} />
        <StatCard label="Total Registrations" value={data.summary.totalRegistrations} change={data.changes?.registrations ?? 0} color="#fb923c" icon={ClipboardList} />
      </section>

      <section className="grid gap-4 xl:grid-cols-5">
        <article className={`${CARD} p-5 xl:col-span-3`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <BarChart3 className="size-4 text-emerald-300" />
              Engagement Overview
            </h2>
            <div className="flex flex-wrap gap-3 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-emerald-400" /> Students</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-sky-400" /> Events</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-violet-400" /> Registrations</span>
            </div>
          </div>
          <EngagementChart
            labels={(data.timeline || []).map((point) => point.date)}
            series={[
              { name: 'Students', color: '#34d399', values: (data.timeline || []).map((point) => point.signups) },
              { name: 'Events', color: '#38bdf8', values: (data.timeline || []).map((point) => point.events || 0) },
              { name: 'Registrations', color: '#a78bfa', values: (data.timeline || []).map((point) => point.registrations) },
            ]}
          />
        </article>
        <article className={`${CARD} p-5 xl:col-span-2`}>
          <h2 className="mb-4 text-sm font-semibold text-white">Event Mix</h2>
          <MixDonut rows={mixRows} />
        </article>
      </section>

      <section className="grid gap-4 xl:grid-cols-3">
        <article className={`${CARD} p-5`}>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Trophy className="size-4 text-amber-300" /> Top Communities
            </h2>
            <Link href="/admin/campuses" className="text-xs font-medium text-emerald-400">View All →</Link>
          </div>
          {communities.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">No communities yet.</p>
          ) : (
            <ul className="space-y-4">
              {communities.map((club, index) => (
                <li key={club.id}>
                  <div className="mb-1.5 flex items-center gap-3">
                    <span className="flex size-7 items-center justify-center rounded-lg text-xs font-bold text-[#07140f]" style={{ background: barColors[index] }}>
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-white">{club.name}</p>
                      <p className="text-[11px] text-slate-500">{club.score.toLocaleString()} {club.unit}</p>
                    </div>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                    <div className="h-full rounded-full" style={{ width: `${Math.max(8, Math.round((club.score / communityMax) * 100))}%`, background: barColors[index] }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className={`${CARD} p-5`}>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Calendar className="size-4 text-emerald-300" /> Upcoming Events
            </h2>
            <Link href="/admin/events" className="text-xs font-medium text-emerald-400">View All →</Link>
          </div>
          {upcoming.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">No upcoming events.</p>
          ) : (
            <ul className="space-y-3">
              {upcoming.map((event) => {
                const date = new Date(`${event.date.slice(0, 10)}T00:00:00`);
                const place = event.mode?.toLowerCase() === 'offline' ? 'On campus' : event.mode?.toLowerCase() === 'hybrid' ? 'Hybrid' : 'Online';
                const clock = formatClock(event.start_time);
                return (
                  <li key={event.id}>
                    <Link href={`/admin/events/${event.id}`} className="flex items-center gap-3 rounded-xl px-1 py-1 hover:bg-white/[0.03]">
                      <span className="flex w-12 shrink-0 flex-col items-center rounded-xl bg-white/[0.04] py-1.5 text-center">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
                          {date.toLocaleDateString('en-US', { month: 'short' })}
                        </span>
                        <span className="text-lg font-bold leading-none text-white">{date.getDate()}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-white">{event.title}</span>
                        <span className="block truncate text-[11px] text-slate-500">{place}{clock ? ` · ${clock}` : ''}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </article>

        <article className={`${CARD} p-5`}>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Zap className="size-4 text-amber-300" /> Recent Activity
            </h2>
            <Link href="/admin/registrations" className="text-xs font-medium text-emerald-400">View All →</Link>
          </div>
          {activity.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">No recent activity.</p>
          ) : (
            <ul className="space-y-3">
              {activity.map((item) => (
                <li key={item.id} className="flex items-start gap-3">
                  <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: item.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-slate-200">{item.label}</span>
                    <span className="text-[11px] text-slate-500">{timeAgo(item.time)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>
    </div>
  );
}
