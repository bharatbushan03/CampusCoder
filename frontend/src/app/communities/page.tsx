'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Building2, MapPin, Search } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { CampusCoderLoader } from '@/components/ui/CampusCoderLoader';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  getCommunitiesForCampus,
  getCommunityCampuses,
  getDefaultCampus,
  type Community,
} from '@/lib/communityDirectory';

export default function CommunitiesPage() {
  const { profile, loading: authLoading } = useAuth();
  const [communities, setCommunities] = useState<Community[]>([]);
  const [campuses, setCampuses] = useState<string[]>([]);
  const [selectedCampus, setSelectedCampus] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (authLoading) return;

    let cancelled = false;
    setLoading(true);
    setError('');

    api<{ ok: boolean; clubs: Community[] }>('/clubs')
      .then(({ clubs }) => {
        if (cancelled) return;
        const activeCommunities = clubs || [];
        const campusOptions = getCommunityCampuses(activeCommunities, profile?.college);
        setCommunities(activeCommunities);
        setCampuses(campusOptions);
        setSelectedCampus(getDefaultCampus(campusOptions, profile?.college));
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load communities.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, profile?.college]);

  const visibleCommunities = useMemo(() => {
    if (profile?.role === 'organizer') {
      return communities.filter((community) => community.id === profile.club_id);
    }
    if (profile?.role === 'student') {
      return getCommunitiesForCampus(communities, profile.college || 'MIET');
    }
    return communities;
  }, [communities, profile?.role, profile?.club_id, profile?.college]);
  const campusCommunities = useMemo(
    () => profile?.role === 'organizer' || profile?.role === 'student'
      ? visibleCommunities
      : getCommunitiesForCampus(visibleCommunities, selectedCampus),
    [visibleCommunities, selectedCampus, profile?.role]
  );
  const filteredCommunities = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return campusCommunities;
    return campusCommunities.filter((community) =>
      [community.name, community.description, community.category]
        .some((value) => value?.toLowerCase().includes(query))
    );
  }, [campusCommunities, searchQuery]);

  if (authLoading || loading) {
    return <CampusCoderLoader fullPage text="Loading communities" />;
  }

  const campusIsLocked = profile?.role === 'student' || profile?.role === 'organizer';

  return (
    <div className="min-h-screen">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-16 space-y-8">
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="space-y-2">
            <p className="text-xs font-mono uppercase tracking-[0.2em] text-emerald-400">Campus directory</p>
            <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-white">Communities</h1>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-400">
              Explore student communities and find the events they organize on your campus.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <label className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 text-xs text-slate-400">
              <MapPin className="size-4 shrink-0 text-emerald-400" />
              <span className="sr-only">Campus</span>
              <select
                aria-label="Select campus"
                value={selectedCampus}
                onChange={(event) => setSelectedCampus(event.target.value)}
                disabled={campusIsLocked}
                className="min-w-36 bg-transparent py-2.5 text-slate-200 outline-none disabled:cursor-not-allowed disabled:opacity-70"
              >
                {campuses.map((campus) => (
                  <option key={campus} value={campus}>{campus}</option>
                ))}
              </select>
            </label>
            <label className="relative">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
              <span className="sr-only">Search communities</span>
              <input
                aria-label="Search communities"
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search communities"
                className="w-full rounded-lg border border-slate-800 bg-slate-900 py-2.5 pl-10 pr-4 text-sm text-slate-200 placeholder:text-slate-600 outline-none transition-colors focus:border-emerald-500/40 sm:w-64"
              />
            </label>
          </div>
        </div>

        {error ? (
          <Card className="p-8 text-center">
            <p className="text-sm text-rose-300">{error}</p>
            <p className="mt-2 text-xs text-slate-500">Refresh the page to try again.</p>
          </Card>
        ) : filteredCommunities.length ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredCommunities.map((community) => (
              <Link
                key={community.id}
                href={`/communities/${encodeURIComponent(community.slug)}`}
                aria-label={`View ${community.name} community and events`}
                className="group flex h-full flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c1424] transition-colors hover:border-emerald-400/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400"
              >
                <div className="relative h-44 w-full overflow-hidden bg-[#10192b]">
                  {community.banner_url ? (
                    <Image
                      src={community.banner_url}
                      alt={`${community.name} banner`}
                      fill
                      unoptimized
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      className="object-contain p-4 transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(16,185,129,0.28),transparent_55%),linear-gradient(160deg,#122033,#0b1220)]" />
                  )}
                  <span className="absolute left-3 top-3 rounded-full border border-white/15 bg-black/50 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.14em] text-white backdrop-blur-sm">
                    {community.category || 'Campus community'}
                  </span>
                  {community.logo_url && (
                    <span className="absolute bottom-3 right-3 size-11 overflow-hidden rounded-xl border border-white/20 bg-black/40">
                      <Image src={community.logo_url} alt="" width={44} height={44} unoptimized className="size-full object-cover" />
                    </span>
                  )}
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <h2 className="text-xl font-bold text-white">{community.name}</h2>
                  <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-400">
                    {community.description || 'Explore events and activities from this campus community.'}
                  </p>
                  <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/10 pt-4 text-xs">
                    <span className="inline-flex min-w-0 items-center gap-1.5 text-slate-400">
                      <MapPin className="size-3.5 shrink-0 text-emerald-400" />
                      <span className="truncate">{community.college || selectedCampus}</span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-emerald-300">
                      Explore <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <Card className="p-10 text-center">
            <Building2 className="mx-auto size-9 text-slate-700" />
            <h2 className="mt-4 text-lg font-semibold text-slate-200">
              {searchQuery ? 'No communities match your search' : `No communities listed for ${selectedCampus || 'this campus'} yet`}
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              {searchQuery
                ? 'Try another name or category.'
                : 'Check back later for communities and their events.'}
            </p>
          </Card>
        )}
      </div>
    </div>
  );
}
