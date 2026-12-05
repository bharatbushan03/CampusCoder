'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Building2, MapPin, Search } from 'lucide-react';
import { FlipBannerCard } from '@/components/ui/FlipBannerCard';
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
  const role = profile?.role;
  const clubId = profile?.club_id;
  const college = profile?.college;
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
        const campusOptions = getCommunityCampuses(activeCommunities, college);
        setCommunities(activeCommunities);
        setCampuses(campusOptions);
        setSelectedCampus(getDefaultCampus(campusOptions, college));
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
  }, [authLoading, college]);

  const visibleCommunities = useMemo(() => {
    if (role === 'organizer') {
      return communities.filter((community) => community.id === clubId);
    }
    if (role === 'student') {
      return getCommunitiesForCampus(communities, college || 'MIET');
    }
    return communities;
  }, [communities, role, clubId, college]);
  const campusCommunities = useMemo(
    () => role === 'organizer' || role === 'student'
      ? visibleCommunities
      : getCommunitiesForCampus(visibleCommunities, selectedCampus),
    [visibleCommunities, selectedCampus, role]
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

  const campusIsLocked = role === 'student' || role === 'organizer';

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
              <FlipBannerCard
                key={community.id}
                href={`/communities/${encodeURIComponent(community.slug)}`}
                name={community.name}
                bannerUrl={community.banner_url}
              >
                <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-300">
                  {community.college || selectedCampus} · {community.category || 'Community'}
                </p>
                <h2 className="mt-2 text-xl font-bold text-white">{community.name}</h2>
                <p className="mt-2 line-clamp-4 text-sm leading-relaxed text-slate-300">
                  {community.description || 'Explore events and activities from this campus community.'}
                </p>
                <span className="mt-auto inline-flex items-center gap-1 pt-4 text-xs font-semibold text-emerald-300">
                  Explore <ArrowRight className="size-3.5" />
                </span>
              </FlipBannerCard>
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
