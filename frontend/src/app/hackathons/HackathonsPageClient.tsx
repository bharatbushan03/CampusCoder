'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Calendar, MapPin, Users, ChevronRight, Code2, Trophy, Sparkles } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { SkeletonCard } from '@/components/ui/Skeleton';
import { AnimatedSection } from '@/components/animations/ScrollAnimations';
import { api } from '@/lib/api';
import { getMockHackathons } from '@/data/mockHackathons';
import type { Hackathon } from '@/types/hackathons';

export default function HackathonsPageClient() {
  const [hackathons, setHackathons] = useState<Hackathon[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDemoData, setIsDemoData] = useState(false);

  useEffect(() => {
    api<{ ok: boolean; hackathons: Hackathon[] }>('/hackathons')
      .then((data) => {
        if (data.hackathons && data.hackathons.length > 0) {
          setHackathons(data.hackathons);
          setIsDemoData(false);
        } else {
          setHackathons(getMockHackathons());
          setIsDemoData(true);
        }
      })
      .catch(() => {
        setHackathons(getMockHackathons());
        setIsDemoData(true);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-6xl mx-auto px-4 py-10 space-y-8">
      <AnimatedSection>
        <div className="space-y-2">
          <p className="text-[11px] font-mono uppercase tracking-widest text-emerald-400">Campus builds</p>
          <h1 className="text-3xl font-extrabold text-white font-mono flex items-center gap-2">
            <Code2 className="size-7 text-emerald-400" /> Hackathons
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Register with your CampusCoder account. If the event needs a team of 2 or more, pick teammates who already have a valid name, email, and campus on this platform.
          </p>
        </div>
      </AnimatedSection>

      {isDemoData && !loading && (
        <div className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300 font-mono">
          <Sparkles className="size-4 shrink-0 text-emerald-400" />
          <span>Preview Mode: Showing interactive sample hackathons. Click any hackathon to explore details, problem statements, and team registration.</span>
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : hackathons.length === 0 ? (
        <Card className="p-10 text-center text-sm text-slate-400">No published hackathons for your campus yet.</Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {hackathons.map((h) => (
            <Link key={h.id} href={`/hackathons/${h.slug}`}>
              <Card className="p-5 h-full bg-slate-900/40 border-slate-800 hover:border-emerald-500/40 transition-all hover:bg-slate-900/60 flex flex-col justify-between group">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-lg font-semibold text-white group-hover:text-emerald-300 transition-colors">
                      {h.title}
                    </h2>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge variant={h.registration_open ? 'accent' : 'default'} className="capitalize">
                        {h.registration_open ? 'Open' : h.status}
                      </Badge>
                      <Badge variant="neutral" className="capitalize text-[10px] text-slate-400 border-slate-700">
                        {h.mode}
                      </Badge>
                    </div>
                  </div>
                  <p className="text-sm text-slate-400 mt-2 line-clamp-2">{h.short_description || 'Campus hackathon'}</p>
                  <div className="mt-4 space-y-1.5 text-xs text-slate-400 font-mono">
                    <p className="flex items-center gap-2">
                      <Calendar className="size-3.5 text-emerald-400" /> {new Date(h.starts_at).toLocaleString()}
                    </p>
                    <p className="flex items-center gap-2">
                      <Users className="size-3.5 text-slate-400" /> Team {h.min_team_size}-{h.max_team_size} · {h.college}
                    </p>
                    {h.venue && (
                      <p className="flex items-center gap-2">
                        <MapPin className="size-3.5 text-slate-400" /> {h.venue}
                      </p>
                    )}
                    {h.prize_pool && (
                      <p className="flex items-center gap-2 text-amber-400/90 font-medium">
                        <Trophy className="size-3.5 text-amber-400 shrink-0" /> {h.prize_pool}
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-5 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs font-mono">
                  <span className="text-slate-500">
                    {h.team_count !== undefined ? `${h.team_count} team${h.team_count === 1 ? '' : 's'} registered` : 'Registration open'}
                  </span>
                  <span className="text-emerald-400 inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                    View page <ChevronRight className="size-3.5" />
                  </span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
