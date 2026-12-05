'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, CalendarDays, MapPin, ShieldAlert } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { CampusCoderLoader } from '@/components/ui/CampusCoderLoader';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { normalizeCampusName, type Community } from '@/lib/communityDirectory';

type CommunityEvent = {
  id: string;
  title: string;
  slug: string;
  short_description?: string | null;
  event_type: string;
  status: string;
  date: string;
  start_time?: string | null;
  mode?: string;
};

function getStatusLabel(status: string): string {
  if (status === 'published') return 'Upcoming';
  if (status === 'completed') return 'Completed';
  if (status === 'cancelled') return 'Cancelled';
  return status;
}

export default function CommunityEventsPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const { profile, loading: authLoading } = useAuth();
  const [community, setCommunity] = useState<Community | null>(null);
  const [events, setEvents] = useState<CommunityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (authLoading || !slug) return;

    let cancelled = false;
    setLoading(true);
    setError('');

    const loadCommunityEvents = async () => {
      try {
        const { club } = await api<{ ok: boolean; club: Community }>(
          `/clubs/${encodeURIComponent(slug)}`
        );
        if (!club || club.is_active === false) {
          throw new Error('Community not found.');
        }

        const isCampusScopedUser = profile?.role === 'student' || profile?.role === 'organizer';
        const belongsToAnotherCampus = isCampusScopedUser &&
          normalizeCampusName(profile?.college) !== normalizeCampusName(club.college);
        const params = new URLSearchParams({
          club: club.slug,
          college: club.college || 'MIET',
        });
        const { events: communityEvents } = belongsToAnotherCampus
          ? { events: [] }
          : await api<{ ok: boolean; events: CommunityEvent[] }>(`/events?${params.toString()}`);

        if (!cancelled) {
          setCommunity(club);
          setEvents(communityEvents || []);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load this community.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadCommunityEvents();

    return () => {
      cancelled = true;
    };
  }, [authLoading, profile?.college, profile?.role, slug]);

  if (authLoading || loading) {
    return <CampusCoderLoader fullPage text="Loading community events" />;
  }

  if (error || !community) {
    return (
      <div className="mx-auto w-full max-w-4xl px-4 py-16">
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-300">{error || 'Community not found.'}</p>
          <Link href="/communities" className="mt-5 inline-flex items-center gap-2 text-sm text-emerald-400 hover:text-emerald-300">
            <ArrowLeft className="size-4" /> Back to communities
          </Link>
        </Card>
      </div>
    );
  }

  const belongsToAnotherCampus = profile?.role === 'student' &&
    normalizeCampusName(profile?.college) !== normalizeCampusName(community.college);
  const blockedOtherClub = profile?.role === 'organizer' && community.id !== profile.club_id;

  return (
    <div className="mx-auto min-h-screen w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8 md:py-16">
      <div className="mb-8">
        <Link href="/communities" className="mb-5 inline-flex items-center gap-1 text-xs font-mono text-slate-400 transition-colors hover:text-emerald-400">
          <ArrowLeft className="size-3" /> All communities
        </Link>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 text-xs font-mono uppercase tracking-[0.2em] text-emerald-400">
              {community.category || 'Campus community'}
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-white md:text-4xl">{community.name}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
              {community.description || `Events organized by ${community.name}.`}
            </p>
          </div>
          <span className="inline-flex items-center gap-2 text-xs text-slate-400">
            <MapPin className="size-4 text-emerald-400" />
            {community.college || 'MIET'}
          </span>
        </div>
      </div>

      <div className="mb-5 flex items-center justify-between border-b border-slate-800 pb-4">
        <h2 className="text-xl font-semibold text-white">Community events</h2>
        {!belongsToAnotherCampus && !blockedOtherClub && (
          <span className="text-xs text-slate-500">{events.length} {events.length === 1 ? 'event' : 'events'}</span>
        )}
      </div>

      {belongsToAnotherCampus || blockedOtherClub ? (
        <Card className="p-8">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-amber-400" />
            <div>
              <h3 className="font-semibold text-slate-100">
                {blockedOtherClub ? 'This club is outside your access' : 'This community is on another campus'}
              </h3>
              <p className="mt-1 text-sm text-slate-400">
                {blockedOtherClub
                  ? 'Organizers can view their own club, not the other clubs on the same campus.'
                  : 'Your account can view communities, events, and projects from your campus.'}
              </p>
              <Link href="/communities" className="mt-4 inline-flex items-center gap-1 text-sm text-emerald-400 hover:text-emerald-300">
                Browse your campus communities <ArrowRight className="size-4" />
              </Link>
            </div>
          </div>
        </Card>
      ) : events.length ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {events.map((event) => (
            <Card key={event.id} hoverEffect className="p-5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="default">{event.event_type.replace(/_/g, ' ')}</Badge>
                <Badge variant={event.status === 'published' ? 'accent' : event.status === 'completed' ? 'success' : 'warning'}>
                  {getStatusLabel(event.status)}
                </Badge>
              </div>
              <h3 className="mt-3 text-lg font-semibold text-white">
                <Link href={`/events/${event.slug}`} className="transition-colors hover:text-emerald-300">
                  {event.title}
                </Link>
              </h3>
              {event.short_description && (
                <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slate-400">{event.short_description}</p>
              )}
              <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="size-3.5 text-slate-600" /> {event.date || 'Date to be announced'}
                </span>
                {event.start_time && <span>{event.start_time}</span>}
                {event.mode && <span className="capitalize">{event.mode}</span>}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="p-10 text-center">
          <CalendarDays className="mx-auto size-9 text-slate-700" />
          <h3 className="mt-4 font-semibold text-slate-200">No events listed yet</h3>
          <p className="mt-2 text-sm text-slate-500">Check back later for events from this community.</p>
        </Card>
      )}
    </div>
  );
}
