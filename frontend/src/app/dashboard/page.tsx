'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  Code2,
  ExternalLink,
  GraduationCap,
  MapPin,
  School,
  Settings,
  ShieldAlert,
  Sparkles,
  Trophy,
  UsersRound,
  LogOut,
  X,
  BookOpen,
  Camera,
  Download,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toast } from 'sonner';
import { SecurityActivity } from '@/components/dashboard/SecurityActivity';

type ProfileType = {
  id: string;
  role?: string | null;
  full_name: string | null;
  college: string | null;
  branch: string | null;
  year: string | null;
  avatar_url?: string | null;
};
type EventRow = {
  id: string;
  title: string;
  slug: string;
  mode: string;
  date: string;
  meeting_link: string | null;
  start_time?: string | null;
  end_time?: string | null;
  event_type?: string | null;
};
type RegistrationType = {
  id: string;
  attendance_status: 'registered' | 'attended' | 'absent';
  events: EventRow;
};
type CertificateType = {
  id: string;
  created_at: string;
  download_url: string;
  event: { title: string; slug: string } | null;
  hackathon: { title: string; slug: string } | null;
};
type HackathonMembershipType = {
  role: string;
  attendance_status: 'registered' | 'attended' | 'absent';
  hackathon_teams?: {
    name?: string;
    status?: string;
    hackathons?: { title?: string; slug?: string; starts_at?: string; ends_at?: string } | null;
  } | null;
};

function EmptyStateCard({
  activeTab,
  hasNextEvent,
}: {
  activeTab: 'upcoming' | 'completed';
  hasNextEvent: boolean;
}) {
  return (
    <Card hoverEffect={false} className="relative overflow-hidden border-dashed border-slate-800 bg-slate-900/20 px-6 py-14 text-center sm:px-10">
      <div className="pointer-events-none absolute -right-10 -top-20 size-56 rounded-full bg-emerald-500/[0.06] blur-3xl" />
      <div className="relative mx-auto flex size-14 items-center justify-center rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.08]">
        {activeTab === 'upcoming'
          ? <CalendarDays className="size-6 text-emerald-300" />
          : <CheckCircle2 className="size-6 text-slate-400" />}
      </div>
      <div className="relative mt-5 space-y-2">
        <p className="text-xl font-semibold tracking-tight text-white">
          {activeTab === 'completed'
            ? 'Your event history is waiting'
            : hasNextEvent
              ? 'You’re all set for your next event'
              : 'Your next chapter starts here'}
        </p>
        <p className="mx-auto max-w-sm text-sm leading-relaxed text-slate-400">
          {activeTab === 'completed'
            ? 'Once you attend a campus event, you can revisit it here.'
            : hasNextEvent
              ? 'Your next booking is highlighted above. Discover another workshop, sprint, or campus meetup.'
              : 'Find a workshop, coding sprint, or campus meetup and make it part of your learning journey.'}
        </p>
      </div>
      <Link
        href={activeTab === 'completed' ? '/events/archive' : '/events'}
        className={`relative mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
          activeTab === 'upcoming'
            ? 'border-emerald-400/40 bg-emerald-500 text-[#080b11] hover:bg-emerald-400'
            : 'border-white/[0.12] text-slate-200 hover:bg-white/[0.04]'
        }`}
      >
        {activeTab === 'completed' ? 'Browse event archive' : 'Explore campus events'}
        <ArrowRight className="size-4" />
      </Link>
    </Card>
  );
}

function formatEventDate(value: string | null | undefined): string {
  if (!value) return 'Date to be announced';
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return 'Date to be announced';
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getEventDay(value: string | null | undefined): number {
  if (!value) return Number.POSITIVE_INFINITY;
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? Number.POSITIVE_INFINITY : date.getTime();
}

function isUpcomingEvent(value: string | null | undefined, today: number): boolean {
  const eventDay = getEventDay(value);
  return Number.isFinite(eventDay) && eventDay >= today;
}

function daysUntilLabel(value: string | null | undefined, today: number): string | null {
  const eventDay = getEventDay(value);
  if (!Number.isFinite(eventDay)) return null;
  const diff = Math.round((eventDay - today) / 86_400_000);
  if (diff < 0) return null;
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return `In ${diff} days`;
}

function formatEventTime(start?: string | null, end?: string | null): string {
  if (!start) return 'Time to be announced';
  const format = (value: string) => {
    const [hours, minutes] = value.split(':').map(Number);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return value;
    return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
  };
  return end ? `${format(start)} – ${format(end)}` : format(start);
}

function RegistrationCard({ reg, isUpcoming, handleCancelRegistration }: {
  reg: RegistrationType; 
  isUpcoming: boolean; 
  handleCancelRegistration: (regId: string, eventTitle: string) => void;
}) {
  const ev = reg.events;
  const eventDate = ev.date ? new Date(`${ev.date.slice(0, 10)}T12:00:00`) : null;
  const validDate = eventDate && !Number.isNaN(eventDate.getTime()) ? eventDate : null;

  return (
    <Card hoverEffect={false} className="group border-slate-800/70 bg-slate-900/30 p-5 transition-colors hover:border-slate-700 sm:p-6">
      <div className="flex flex-col gap-5 sm:flex-row">
        <div className={`flex h-20 w-full shrink-0 flex-row items-center justify-center gap-3 rounded-xl border px-4 sm:h-24 sm:w-24 sm:flex-col sm:gap-0 ${
          isUpcoming
            ? 'border-emerald-500/20 bg-emerald-500/[0.07]'
            : 'border-slate-800 bg-slate-950/60'
        }`}>
          {validDate ? (
            <>
              <span className={`text-[11px] font-semibold uppercase tracking-wide ${isUpcoming ? 'text-emerald-300' : 'text-slate-500'}`}>
                {validDate.toLocaleDateString('en-US', { month: 'short' })}
              </span>
              <span className="text-2xl font-bold leading-none text-white">{validDate.getDate()}</span>
            </>
          ) : (
            <CalendarDays className={`size-5 ${isUpcoming ? 'text-emerald-300' : 'text-slate-500'}`} />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-2.5 py-1 text-[10px] font-medium ${
              isUpcoming
                ? 'border-emerald-500/20 bg-emerald-500/[0.07] text-emerald-300'
                : 'border-slate-700 bg-slate-800/60 text-slate-400'
            }`}>
              {isUpcoming ? 'Upcoming' : 'Attended'}
            </span>
            {ev.event_type && (
              <span className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                {ev.event_type.replace(/_/g, ' ')}
              </span>
            )}
          </div>
          <h3 className="mt-2 text-lg font-semibold leading-snug text-white transition-colors group-hover:text-emerald-300">
            {ev.title}
          </h3>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="size-3.5 text-slate-500" />
              {formatEventTime(ev.start_time, ev.end_time)}
            </span>
            <span className="inline-flex items-center gap-1.5 capitalize">
              <MapPin className="size-3.5 text-slate-500" />
              {ev.mode || 'Mode to be announced'}
            </span>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Link
              href={`/events/${ev.slug}`}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0e1422] px-3 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:border-white/[0.18] hover:bg-[#151c2f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
            >
              Event details <ChevronRight className="size-3.5" />
            </Link>
            {isUpcoming && ev.meeting_link && (
              <a
                href={ev.meeting_link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-[#080b11] transition-colors hover:bg-emerald-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
              >
                Join event <ExternalLink className="size-3.5" />
              </a>
            )}
            {isUpcoming && (
              <button
                type="button"
                onClick={() => handleCancelRegistration(reg.id, ev.title)}
                className="rounded-lg px-3 py-2 text-xs text-slate-500 transition-colors hover:bg-red-500/10 hover:text-red-300"
              >
                Cancel RSVP
              </button>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}

export default function StudentDashboard() {
  const router = useRouter();
  const { user, loading: authLoading, logout, refresh } = useAuth();
  const [dataLoading, setDataLoading] = useState(true);
  const [profile, setProfile] = useState<ProfileType | null>(null);
  const [registrations, setRegistrations] = useState<RegistrationType[]>([]);
  const [hackathonTeams, setHackathonTeams] = useState<HackathonMembershipType[]>([]);
  const [certificates, setCertificates] = useState<CertificateType[]>([]);
  const [activeTab, setActiveTab] = useState<'upcoming' | 'completed'>('upcoming');
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement>(null);

  const currentDate = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
  }, []);

  const visibleRegistrations = useMemo(() => registrations.filter((reg) => {
    const eventTitle = reg.events.title.toLowerCase();
    const eventSlug = reg.events.slug.toLowerCase();
    const isDSAChallenge =
      eventSlug.includes('dsa-7-days') ||
      eventSlug.includes('master-dsa') ||
      eventTitle.includes('master dsa') ||
      eventTitle.includes('dsa in 7') ||
      eventTitle.includes('7 days challenge') ||
      eventSlug === 'dsa-7-days-challenge-2026';
    return !isDSAChallenge;
  }), [registrations]);

  const upcomingRegistrations = useMemo(
    () => visibleRegistrations
      .filter((reg) => isUpcomingEvent(reg.events.date, currentDate.getTime()))
      .sort((a, b) => getEventDay(a.events.date) - getEventDay(b.events.date)),
    [visibleRegistrations, currentDate]
  );
  const completedRegistrations = useMemo(
    () => visibleRegistrations
      .filter((reg) => {
        const eventDay = getEventDay(reg.events.date);
        return reg.attendance_status === 'attended'
          && Number.isFinite(eventDay)
          && eventDay < currentDate.getTime();
      })
      .sort((a, b) => getEventDay(b.events.date) - getEventDay(a.events.date)),
    [visibleRegistrations, currentDate]
  );
  const attendedHackathonTeams = useMemo(
    () => hackathonTeams.filter((membership) => {
      const hackathon = membership.hackathon_teams?.hackathons;
      const endDate = hackathon?.ends_at || hackathon?.starts_at;
      return membership.attendance_status === 'attended'
        && membership.hackathon_teams?.status === 'registered'
        && Boolean(endDate)
        && new Date(endDate as string).getTime() < currentDate.getTime();
    }),
    [hackathonTeams, currentDate]
  );
  const filteredRegistrations = activeTab === 'upcoming'
    ? upcomingRegistrations
    : completedRegistrations;
  const nextRegistration = upcomingRegistrations[0] ?? null;

  const [editForm, setEditForm] = useState<{
    full_name: string;
    college: string | null;
    branch: string | null;
    year: string | null;
    avatar_url?: string | null;
  }>({
    full_name: '',
    college: null,
    branch: null,
    year: null,
    avatar_url: null,
  });

  const loadDashboardData = async () => {
    try {
      const data = await api<{
        ok: boolean;
        profile: ProfileType | null;
        registrations: RegistrationType[];
        hackathon_teams?: HackathonMembershipType[];
        certificates?: CertificateType[];
      }>('/me');
      if (data.profile) {
        setProfile(data.profile);
        setEditForm({
          full_name: data.profile.full_name || '',
          college: data.profile.college,
          branch: data.profile.branch,
          year: data.profile.year,
          avatar_url: data.profile.avatar_url ?? null,
        });
      }
      setRegistrations(data.registrations || []);
      setHackathonTeams(data.hackathon_teams || []);
      setCertificates(data.certificates || []);
    } catch (err) {
      console.error('Error loading dashboard data:', err);
      toast.error('Failed to load dashboard data');
    } finally {
      setDataLoading(false);
    }
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login?redirect=/dashboard');
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (authLoading) return;
    if (user) {
      void loadDashboardData();
    } else {
      setDataLoading(false);
    }
  }, [user, authLoading]);

  const handleSignOut = async () => {
    try {
      await logout();
      router.push('/login');
      toast.success('Logged out successfully');
    } catch (err) {
      console.error('Sign out failed:', err);
      toast.error('Could not sign out. Please try again.');
    }
  };

  const handleAvatarFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reset input so selecting the same file triggers change if desired
    e.target.value = '';

    if (file.size > 5 * 1024 * 1024) {
      toast.error('Profile picture must be under 5MB');
      return;
    }

    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif'];
    const isImage = allowedTypes.includes(file.type.toLowerCase()) || /\.(jpe?g|png|webp|gif|avif|heic|heif)$/i.test(file.name);
    if (!isImage) {
      toast.error('Please choose a valid image file (PNG, JPG, WEBP, HEIC)');
      return;
    }

    setIsUploadingAvatar(true);
    const toastId = toast.loading('Uploading profile picture...');

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/me/avatar', {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || `Upload failed (${res.status})`);
      }

      const newAvatarUrl = (data.url as string) || null;
      setProfile(prev => prev ? { ...prev, avatar_url: newAvatarUrl } : null);
      setEditForm(prev => ({ ...prev, avatar_url: newAvatarUrl }));
      await refresh();
      toast.success('Profile picture updated!', { id: toastId });
    } catch (err: any) {
      console.error('Avatar upload error:', err);
      toast.error(err.message || 'Failed to upload profile picture', { id: toastId });
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setIsUploadingAvatar(true);
    const toastId = toast.loading('Removing profile picture...');
    try {
      await api('/me', {
        method: 'PUT',
        body: JSON.stringify({ avatar_url: null }),
      });
      setProfile(prev => prev ? { ...prev, avatar_url: null } : null);
      setEditForm(prev => ({ ...prev, avatar_url: null }));
      await refresh();
      toast.success('Profile picture removed', { id: toastId });
    } catch (err: any) {
      console.error('Error removing avatar:', err);
      toast.error(err.message || 'Failed to remove avatar', { id: toastId });
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);

    try {
      await api('/me', {
        method: 'PUT',
        body: JSON.stringify(editForm),
      });

      setProfile(prev => prev ? { ...prev, ...editForm } : null);
      setIsEditingProfile(false);
      await refresh();
      toast.success('Profile updated successfully');
    } catch (err) {
      console.error('Error updating profile:', err);
      toast.error('Update failed: ' + (err instanceof Error ? err.message : 'Unknown error'));
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleCancelRegistration = async (regId: string, eventTitle: string) => {
    toast.custom((t) => (
      <Card glass={false} className="p-6 border-slate-800 bg-slate-950 max-w-sm space-y-4">
        <p className="text-sm text-slate-300 font-medium">Cancel registration for <span className="text-white font-bold">{eventTitle}</span>?</p>
        <div className="flex gap-2">
          <Button variant="danger" size="sm" className="flex-1" onClick={async () => {
            try {
              await api(`/me/registrations/${regId}`, { method: 'DELETE' });
              setRegistrations(prev => prev.filter(r => r.id !== regId));
              toast.dismiss(t);
              toast.success('RSVP Cancelled');
            } catch (err) {
              console.error('Error canceling registration:', err);
              toast.error(err instanceof Error ? err.message : 'Failed to cancel registration');
            }
          }}>Confirm</Button>
          <Button variant="outline" size="sm" className="flex-1" onClick={() => toast.dismiss(t)}>Keep it</Button>
        </div>
      </Card>
    ));
  };

  const profileGaps = [
    !profile?.college && 'campus',
    !profile?.branch && 'branch',
    !profile?.year && 'year',
  ].filter((gap): gap is string => Boolean(gap));
  const firstName = profile?.full_name?.trim().split(/\s+/)[0] || 'there';
  const initials = profile?.full_name
    ? profile.full_name.split(' ').filter(Boolean).map((part) => part[0]).slice(0, 2).join('').toUpperCase()
    : 'CC';
  const eventList = activeTab === 'upcoming' && nextRegistration
    ? upcomingRegistrations.slice(1)
    : filteredRegistrations;
  const nextEvent = nextRegistration?.events;
  const nextEventDate = nextEvent
    ? new Date(`${nextEvent.date.slice(0, 10)}T12:00:00`)
    : null;

  if (authLoading || (user && dataLoading)) {
    return (
      <div className="mx-auto min-h-screen w-full max-w-7xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
        <Skeleton variant="card" className="h-52" />
        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton variant="card" className="h-28" />
          <Skeleton variant="card" className="h-28" />
          <Skeleton variant="card" className="h-28" />
        </div>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(300px,0.8fr)]">
          <Skeleton variant="card" className="h-80" />
          <div className="space-y-4">
            <Skeleton variant="card" className="h-52" />
            <Skeleton variant="card" className="h-52" />
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-[calc(100vh-10rem)] flex-col items-center justify-center px-4 py-24">
        <Card hoverEffect={false} className="w-full max-w-md space-y-6 border-slate-800/70 bg-slate-900/40 p-8 text-center sm:p-10">
          <div className="mx-auto flex size-14 items-center justify-center rounded-2xl border border-amber-500/20 bg-amber-500/10">
            <ShieldAlert className="size-6 text-amber-300" />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-mono uppercase tracking-[0.18em] text-emerald-400">Member space</p>
            <h1 className="text-2xl font-bold tracking-tight text-white">Sign in to your console</h1>
            <p className="text-sm leading-relaxed text-slate-400">Your events, teams, and account settings are waiting for you.</p>
          </div>
          <div className="flex flex-col gap-3">
            <Link href="/login" className="inline-flex h-11 w-full items-center justify-center rounded-lg border border-emerald-400/40 bg-emerald-500 text-sm font-semibold text-[#080b11] hover:bg-emerald-400">Sign in</Link>
            <Link href="/events" className="inline-flex h-11 w-full items-center justify-center rounded-lg text-sm text-slate-300 transition-colors hover:bg-white/[0.05] hover:text-white">Explore public events</Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="relative isolate min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute -top-32 left-1/3 -z-10 size-[34rem] rounded-full bg-emerald-500/[0.06] blur-[120px]" />
      <div className="mx-auto w-full max-w-7xl space-y-8 px-4 py-8 sm:px-6 sm:py-10 lg:px-8 lg:py-12">
        <header className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-gradient-to-br from-[#121e2c] via-[#0d1420] to-[#0b1019] p-6 shadow-2xl shadow-black/20 sm:p-8 lg:p-10">
          <div className="pointer-events-none absolute -right-20 -top-28 size-80 rounded-full border border-emerald-300/[0.08]" />
          <div className="pointer-events-none absolute -right-6 -top-14 size-52 rounded-full border border-emerald-300/[0.08]" />
          <div className="relative flex flex-col gap-7 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <h1 className="mt-1 text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-5xl">
                Welcome back, <span className="text-emerald-300">{firstName}</span>
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-400 sm:text-base">
                Pick up where you left off. Your next event, teams, and campus resources are ready when you are.
              </p>
              {profileGaps.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingProfile(true);
                    document.getElementById('profile-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }}
                  className="mt-4 inline-flex items-center gap-2 rounded-full border border-amber-400/25 bg-amber-400/10 px-3 py-1.5 text-left text-xs text-amber-100 transition-colors hover:bg-amber-400/15"
                >
                  Add your {profileGaps.join(', ')} so organizers know where you study.
                </button>
              )}
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/events" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-500 px-4 py-2 text-sm font-semibold text-[#080b11] shadow-sm transition-colors hover:bg-emerald-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300">
                  Explore events <ArrowUpRight className="size-4" />
                </Link>
                <Link href="/communities" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/[0.1] bg-[#0e1422] px-4 py-2 text-sm font-medium text-slate-100 transition-colors hover:border-white/[0.18] hover:bg-[#151c2f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300">
                  Find your community <UsersRound className="size-4" />
                </Link>
              </div>
            </div>
            <div className="flex items-center gap-3 self-start rounded-2xl border border-white/[0.08] bg-black/20 p-3 md:self-auto">
              <div className="relative flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-emerald-300/20 bg-emerald-500/10 text-sm font-bold text-emerald-200">
                {profile?.avatar_url
                  ? <Image src={profile.avatar_url} alt="" fill unoptimized className="object-cover" />
                  : initials}
              </div>
              <div className="min-w-0">
                <p className="max-w-48 truncate text-sm font-semibold text-white">{profile?.full_name || 'CampusCoder member'}</p>
                <p className="mt-0.5 max-w-48 truncate text-xs text-slate-400">{profile?.college || 'Campus not set'}</p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                aria-label="Sign out"
                title="Sign out"
                className="ml-1 inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] text-slate-400 transition-colors hover:border-rose-400/20 hover:bg-rose-400/10 hover:text-rose-300"
              >
                <LogOut className="size-4" />
              </button>
            </div>
          </div>
        </header>

        <section aria-label="Your activity overview" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              label: 'Events joined',
              value: registrations.length,
              hint: 'Jump to your schedule',
              icon: CalendarDays,
              color: 'text-emerald-300 bg-emerald-400/10 border-emerald-400/15',
              onClick: () => {
                setActiveTab('upcoming');
                document.getElementById('schedule')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              },
            },
            {
              label: 'Coming up',
              value: upcomingRegistrations.length,
              hint: 'On your calendar',
              icon: Sparkles,
              color: 'text-sky-300 bg-sky-400/10 border-sky-400/15',
              onClick: () => {
                setActiveTab('upcoming');
                document.getElementById('schedule')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              },
            },
            {
              label: 'Hackathon teams',
              value: hackathonTeams.length,
              hint: hackathonTeams.length ? 'Open your teams' : 'Find a hackathon',
              icon: Trophy,
              color: 'text-amber-300 bg-amber-400/10 border-amber-400/15',
              onClick: () => {
                if (hackathonTeams.length) {
                  document.getElementById('teams')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                } else {
                  router.push('/hackathons');
                }
              },
            },
            {
              label: 'Certificates',
              value: certificates.length,
              hint: 'Ready to download',
              icon: Award,
              color: 'text-violet-300 bg-violet-400/10 border-violet-400/15',
              onClick: () => {
                document.getElementById('certificates')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              },
            },
          ].map((stat) => (
            <button
              key={stat.label}
              type="button"
              onClick={stat.onClick}
              className="rounded-xl text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
            >
              <Card hoverEffect={false} className="flex h-full items-center gap-4 border-white/[0.07] bg-[#0e1422]/80 p-5 transition-colors hover:border-emerald-400/25 sm:p-6">
                <div className={`flex size-11 shrink-0 items-center justify-center rounded-xl border ${stat.color}`}>
                  <stat.icon className="size-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-2xl font-bold tracking-tight text-white">{stat.value}</p>
                  <p className="text-sm font-medium text-slate-300">{stat.label}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{stat.hint}</p>
                </div>
              </Card>
            </button>
          ))}
        </section>

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.8fr)]">
          <section className="min-w-0 space-y-6">
            <Card hoverEffect={false} className="relative overflow-hidden border-emerald-400/15 bg-gradient-to-br from-emerald-500/[0.09] via-[#101a23] to-[#0e1422] p-6 sm:p-8">
              <div className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full border border-emerald-200/[0.08]" />
              <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-300">
                    <span className="size-1.5 animate-pulse rounded-full bg-emerald-300" />
                    {nextEvent ? (daysUntilLabel(nextEvent.date, currentDate.getTime()) || 'Your next event') : 'Ready when you are'}
                  </div>
                  {nextEvent ? (
                    <>
                      <h2 className="mt-3 text-2xl font-bold leading-tight tracking-tight text-white sm:text-3xl">
                        {nextEvent.title}
                      </h2>
                      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-300">
                        <span className="inline-flex items-center gap-2">
                          <CalendarDays className="size-4 text-emerald-300" />
                          {formatEventDate(nextEvent.date)}
                        </span>
                        <span className="inline-flex items-center gap-2">
                          <Clock className="size-4 text-emerald-300" />
                          {formatEventTime(nextEvent.start_time, nextEvent.end_time)}
                        </span>
                        <span className="inline-flex items-center gap-2 capitalize">
                          <MapPin className="size-4 text-emerald-300" />
                          {nextEvent.mode || 'Mode to be announced'}
                        </span>
                      </div>
                      <div className="mt-6 flex flex-wrap gap-3">
                        <Link href={`/events/${nextEvent.slug}`} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-500 px-4 py-2 text-sm font-semibold text-[#080b11] transition-colors hover:bg-emerald-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
                          Open event <ArrowRight className="size-4" />
                        </Link>
                        {nextEvent.meeting_link && (
                          <a href={nextEvent.meeting_link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/[0.1] bg-[#0e1422] px-4 py-2 text-sm font-medium text-slate-100 transition-colors hover:border-white/[0.18] hover:bg-[#151c2f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
                            Join session <ExternalLink className="size-4" />
                          </a>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <h2 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                        Make your next move
                      </h2>
                      <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-400">
                        Find a campus event, meet your people, and keep building your skills.
                      </p>
                      <Link href="/events" className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-500 px-4 py-2 text-sm font-semibold text-[#080b11] transition-colors hover:bg-emerald-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
                        Find an event <ArrowRight className="size-4" />
                      </Link>
                    </>
                  )}
                </div>
                {nextEventDate && Number.isFinite(nextEventDate.getTime()) && (
                  <div className="flex w-full shrink-0 items-center gap-4 rounded-2xl border border-white/[0.08] bg-[#080b11]/40 p-4 sm:w-36 sm:flex-col sm:gap-1 sm:py-6">
                    <span className="flex size-11 items-center justify-center rounded-xl bg-emerald-400/10 text-emerald-200 sm:size-10">
                      <CalendarDays className="size-5" />
                    </span>
                    <span className="text-sm font-medium text-slate-300 sm:mt-2">
                      {nextEventDate.toLocaleDateString('en-US', { month: 'short' })}
                    </span>
                    <span className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
                      {nextEventDate.getDate()}
                    </span>
                    <span className="ml-auto text-xs text-slate-500 sm:ml-0">
                      {nextEventDate.getFullYear()}
                    </span>
                  </div>
                )}
              </div>
            </Card>

            <section id="schedule" aria-labelledby="schedule-heading" className="scroll-mt-24 space-y-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-xs font-medium text-emerald-300">Your activity</p>
                  <h2 id="schedule-heading" className="mt-1 text-2xl font-bold tracking-tight text-white">
                    Your event schedule
                  </h2>
                </div>
                <Link href="/events" className="inline-flex items-center gap-1 text-sm font-medium text-slate-400 transition-colors hover:text-emerald-300">
                  Browse all events <ArrowUpRight className="size-4" />
                </Link>
              </div>

              <div role="group" aria-label="Filter event history" className="inline-flex max-w-full gap-1 rounded-xl border border-white/[0.07] bg-[#0a0e16] p-1">
                {([
                  ['upcoming', 'Upcoming', upcomingRegistrations.length],
                  ['completed', 'Attended', completedRegistrations.length],
                ] as const).map(([tab, label, count]) => (
                  <button
                    key={tab}
                    type="button"
                    aria-pressed={activeTab === tab}
                    onClick={() => setActiveTab(tab)}
                    className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${
                      activeTab === tab
                        ? 'bg-white/[0.08] text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                    <span className={`rounded-full px-2 py-0.5 text-[10px] ${
                      activeTab === tab ? 'bg-emerald-400/15 text-emerald-200' : 'bg-white/[0.06] text-slate-500'
                    }`}>
                      {count}
                    </span>
                  </button>
                ))}
              </div>

              {eventList.length > 0 ? (
                <div className="space-y-3">
                  {eventList.map((reg) => (
                    <RegistrationCard
                      key={reg.id}
                      reg={reg}
                      isUpcoming={isUpcomingEvent(reg.events.date, currentDate.getTime())}
                      handleCancelRegistration={handleCancelRegistration}
                    />
                  ))}
                </div>
              ) : (
                <EmptyStateCard activeTab={activeTab} hasNextEvent={Boolean(nextEvent)} />
              )}
            </section>

            {activeTab === 'completed' && attendedHackathonTeams.length > 0 && (
              <section aria-labelledby="hackathons-attended-heading" className="space-y-3">
                <div>
                  <p className="text-xs font-medium text-amber-300">Hackathon history</p>
                  <h2 id="hackathons-attended-heading" className="mt-1 text-xl font-bold text-white">
                    Hackathons attended
                  </h2>
                </div>
                {attendedHackathonTeams.map((membership, index) => {
                  const hackathon = membership.hackathon_teams?.hackathons;
                  return (
                    <Card key={`${hackathon?.slug || 'hackathon'}-${index}`} hoverEffect={false} className="border-slate-800/70 bg-slate-900/30 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="font-medium text-white">{hackathon?.title || 'Hackathon'}</p>
                          <p className="mt-1 text-xs text-slate-400">
                            Team: {membership.hackathon_teams?.name || 'Participant'}
                          </p>
                        </div>
                        {hackathon?.slug && (
                          <Link href={`/hackathons/${hackathon.slug}`} className="text-xs text-emerald-300 hover:text-emerald-200">
                            Event details
                          </Link>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </section>
            )}

            <section id="certificates" aria-labelledby="certificates-heading" className="scroll-mt-24 space-y-3">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-violet-300">Achievements</p>
                  <h2 id="certificates-heading" className="mt-1 text-xl font-bold text-white">
                    Your certificates
                  </h2>
                </div>
                <span className="text-xs text-slate-500">{certificates.length} available</span>
              </div>
              {certificates.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {certificates.map((certificate) => {
                    const title = certificate.event?.title || certificate.hackathon?.title || 'Campus event';
                    const eventUrl = certificate.event?.slug
                      ? `/events/${certificate.event.slug}`
                      : certificate.hackathon?.slug
                        ? `/hackathons/${certificate.hackathon.slug}`
                        : null;
                    return (
                      <Card key={certificate.id} hoverEffect={false} className="border-violet-400/15 bg-[#0e1422]/80 p-4">
                        <div className="flex items-start gap-3">
                          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-violet-400/15 bg-violet-400/10 text-violet-200">
                            <Award className="size-5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium text-white">{title}</p>
                            <p className="mt-1 text-xs text-slate-500">
                              Issued {new Date(certificate.created_at).toLocaleDateString('en-US')}
                            </p>
                            <div className="mt-3 flex items-center gap-3">
                              <a
                                href={certificate.download_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300 hover:text-emerald-200"
                              >
                                <Download className="size-3.5" /> Download
                              </a>
                              {eventUrl && (
                                <Link href={eventUrl} className="text-xs text-slate-400 hover:text-white">
                                  Event details
                                </Link>
                              )}
                            </div>
                          </div>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              ) : (
                <Card hoverEffect={false} className="border-dashed border-slate-800 bg-slate-900/20 p-5 text-sm text-slate-400">
                  Certificates will appear here after an organizer issues them for an event you attended.
                </Card>
              )}
            </section>
          </section>

          <aside className="space-y-5">
            <Card id="profile-card" hoverEffect={false} className="scroll-mt-24 overflow-hidden border-white/[0.08] bg-[#0e1422]/90">
              <div className="h-20 bg-gradient-to-r from-emerald-500/20 via-teal-500/10 to-slate-900/10" />
              <div className="px-5 pb-5">
                <div className="-mt-9 flex items-end justify-between">
                  <div className="relative flex size-[4.5rem] items-center justify-center overflow-hidden rounded-2xl border-4 border-[#0e1422] bg-gradient-to-br from-emerald-400/20 to-slate-900 text-lg font-bold text-emerald-100 shadow-lg shadow-black/20">
                    {profile?.avatar_url
                      ? <Image src={profile.avatar_url} alt={profile.full_name || 'Profile photo'} fill unoptimized className="object-cover" />
                      : initials}
                    {isUploadingAvatar && (
                      <span className="absolute inset-0 flex items-center justify-center bg-slate-950/80">
                        <Loader2 className="size-5 animate-spin text-emerald-300" />
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (isEditingProfile) {
                        setEditForm({
                          full_name: profile?.full_name || '',
                          college: profile?.college || '',
                          branch: profile?.branch || '',
                          year: profile?.year || '',
                          avatar_url: profile?.avatar_url ?? null,
                        });
                      }
                      setIsEditingProfile(!isEditingProfile);
                    }}
                    aria-expanded={isEditingProfile}
                    aria-label={isEditingProfile ? 'Close profile editor' : 'Edit profile'}
                    className="inline-flex size-9 items-center justify-center rounded-lg border border-white/[0.08] bg-slate-950/60 text-slate-400 transition-colors hover:border-emerald-400/20 hover:text-emerald-300"
                  >
                    {isEditingProfile ? <X className="size-4" /> : <Settings className="size-4" />}
                  </button>
                </div>

                <div className="mt-3">
                  <h2 className="truncate text-lg font-semibold text-white">{profile?.full_name || 'CampusCoder member'}</h2>
                  <p className="truncate text-xs text-slate-500">{user.email || 'Member account'}</p>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-2">
                  {[
                    { icon: School, label: 'Campus', value: profile?.college },
                    { icon: Code2, label: 'Branch', value: profile?.branch },
                    { icon: GraduationCap, label: 'Year', value: profile?.year ? `${profile.year} year` : null },
                    { icon: BookOpen, label: 'Role', value: profile?.role || 'Student' },
                  ].map((item) => (
                    <div key={item.label} className="min-w-0 rounded-xl border border-white/[0.05] bg-white/[0.025] p-3">
                      <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
                        <item.icon className="size-3.5 text-emerald-300/70" />
                        {item.label}
                      </div>
                      <p className="mt-1 truncate text-xs font-medium text-slate-200">{item.value || 'Not set'}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-white/[0.06] pt-4">
                  <input
                    ref={avatarFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/heic,image/heif"
                    onChange={handleAvatarFileSelect}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => avatarFileInputRef.current?.click()}
                    disabled={isUploadingAvatar}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300 transition-colors hover:text-emerald-200 disabled:opacity-50"
                  >
                    <Camera className="size-3.5" />
                    {profile?.avatar_url ? 'Change photo' : 'Add photo'}
                  </button>
                  {profile?.avatar_url && (
                    <button
                      type="button"
                      onClick={handleRemoveAvatar}
                      disabled={isUploadingAvatar}
                      className="text-xs text-slate-500 transition-colors hover:text-rose-300 disabled:opacity-50"
                    >
                      Remove
                    </button>
                  )}
                  <span className="ml-auto text-[10px] text-slate-600">Up to 5 MB</span>
                </div>

                {isEditingProfile && (
                  <form onSubmit={handleUpdateProfile} className="mt-5 space-y-3 border-t border-white/[0.06] pt-5">
                    <label className="block space-y-1.5">
                      <span className="text-xs text-slate-400">Display name</span>
                      <input
                        value={editForm.full_name}
                        onChange={(event) => setEditForm({ ...editForm, full_name: event.target.value })}
                        className="form-input"
                        required
                        minLength={2}
                        maxLength={100}
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs text-slate-400">Campus</span>
                      <input
                        value={editForm.college ?? ''}
                        onChange={(event) => setEditForm({ ...editForm, college: event.target.value })}
                        className="form-input"
                        required
                        minLength={2}
                        maxLength={150}
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block space-y-1.5">
                        <span className="text-xs text-slate-400">Branch</span>
                        <input
                          value={editForm.branch ?? ''}
                          onChange={(event) => setEditForm({ ...editForm, branch: event.target.value })}
                          className="form-input"
                          required
                          minLength={2}
                          maxLength={100}
                        />
                      </label>
                      <label className="block space-y-1.5">
                        <span className="text-xs text-slate-400">Year</span>
                        <input
                          value={editForm.year ?? ''}
                          onChange={(event) => setEditForm({ ...editForm, year: event.target.value })}
                          className="form-input"
                          required
                        />
                      </label>
                    </div>
                    <div className="flex gap-2 pt-1">
                      <Button type="submit" variant="primary" size="sm" isLoading={isSavingProfile}>Save profile</Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditForm({
                            full_name: profile?.full_name || '',
                            college: profile?.college || '',
                            branch: profile?.branch || '',
                            year: profile?.year || '',
                            avatar_url: profile?.avatar_url ?? null,
                          });
                          setIsEditingProfile(false);
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            </Card>

            <Card hoverEffect={false} className="border-white/[0.08] bg-[#0e1422]/90 p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500">Make the most of CampusCoder</p>
                  <h2 className="mt-1 text-base font-semibold text-white">Quick access</h2>
                </div>
                <ArrowUpRight className="size-4 text-slate-600" />
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                {[
                  { href: '/communities', label: 'Communities', icon: UsersRound },
                  { href: '/resources', label: 'Resources', icon: BookOpen },
                  { href: '/showcase', label: 'Showcase', icon: Sparkles },
                  { href: '/hackathons', label: 'Hackathons', icon: Trophy },
                ].map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="group flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 transition-colors hover:border-emerald-400/20 hover:bg-emerald-400/[0.05]"
                  >
                    <item.icon className="size-4 shrink-0 text-slate-500 transition-colors group-hover:text-emerald-300" />
                    <span className="truncate text-xs font-medium text-slate-300 group-hover:text-white">{item.label}</span>
                  </Link>
                ))}
              </div>
            </Card>

            {hackathonTeams.length > 0 && (
              <Card id="teams" hoverEffect={false} className="scroll-mt-24 border-white/[0.08] bg-[#0e1422]/90 p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-white">Your teams</h2>
                  <span className="rounded-full bg-amber-400/10 px-2 py-1 text-[10px] font-medium text-amber-200">{hackathonTeams.length}</span>
                </div>
                <ul className="mt-3 divide-y divide-white/[0.06]">
                  {hackathonTeams.map((row, index) => {
                    const event = row.hackathon_teams?.hackathons;
                    return (
                      <li key={`${event?.slug || 'team'}-${index}`} className="py-3 first:pt-0 last:pb-0">
                        <Link href={event?.slug ? `/hackathons/${event.slug}` : '/hackathons'} className="group flex items-center gap-3">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-amber-400/15 bg-amber-400/[0.06] text-amber-200">
                            <Trophy className="size-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-slate-200 transition-colors group-hover:text-emerald-300">
                              {row.hackathon_teams?.name || 'Team'}
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-slate-500">
                              {event?.title || 'Hackathon'} · {row.role}
                            </span>
                          </span>
                          <ChevronRight className="size-4 shrink-0 text-slate-600 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald-300" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            )}
          </aside>
        </div>

        <details className="group rounded-2xl">
          <summary className="flex cursor-pointer list-none items-center justify-between rounded-2xl border border-white/[0.07] bg-[#0e1422]/70 px-5 py-4 transition-colors hover:border-white/[0.12] [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-xl border border-emerald-400/15 bg-emerald-400/[0.06] text-emerald-300">
                <ShieldAlert className="size-4" />
              </span>
              <span>
                <span className="block text-sm font-semibold text-slate-200">Account security</span>
                <span className="mt-0.5 block text-xs text-slate-500">Review sign-ins and account changes</span>
              </span>
            </span>
            <ChevronRight className="size-4 text-slate-500 transition-transform group-open:rotate-90" />
          </summary>
          <div className="pt-4">
            <SecurityActivity
              onSessionRevoked={async () => {
                await logout();
                router.push('/login');
                toast.success('Signed out. Reset your password before signing in again if this was not you.');
              }}
            />
          </div>
        </details>
      </div>
    </div>
  );
}
