'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Code2,
  FileText,
  FolderGit2,
  Rocket,
  Trophy,
  UsersRound,
} from 'lucide-react';
import { FlipBannerCard } from '@/components/ui/FlipBannerCard';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Community } from '@/lib/communityDirectory';

type EventRow = {
  id: string;
  title: string;
  slug: string;
  short_description?: string | null;
  event_type: string;
  status: string;
  mode: string;
  date: string;
  banner_url?: string | null;
  college?: string | null;
  club_id?: string | null;
  club?: {
    banner_url?: string | null;
  } | null;
};

type ShowcaseProject = {
  id: string;
  title: string;
  tagline: string;
  description?: string | null;
  techStack: string[];
  category: string;
  githubUrl?: string | null;
  authorName?: string | null;
  authorCollege?: string | null;
};

type ResourceRow = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  created_at: string;
};

function GithubMark({ className = 'size-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2C6.48 2 2 6.58 2 12.26c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.48 0-.24-.01-.87-.01-1.7-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.5-1.11-1.5-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.9 1.57 2.36 1.12 2.94.86.09-.67.35-1.12.63-1.38-2.22-.26-4.55-1.14-4.55-5.07 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.32.1-2.75 0 0 .84-.27 2.75 1.05a9.3 9.3 0 0 1 5 0c1.91-1.32 2.75-1.05 2.75-1.05.55 1.43.2 2.49.1 2.75.64.72 1.03 1.63 1.03 2.75 0 3.94-2.34 4.8-4.57 5.06.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.81 0 .27.18.59.69.48A10.04 10.04 0 0 0 22 12.26C22 6.58 17.52 2 12 2Z" />
    </svg>
  );
}

function formatCount(value: number): string {
  return value > 0 ? String(value) : '0';
}

function formatEventDate(value: string): string {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!year || !month || !day || month < 1 || month > 12) return value;
  return `${months[month - 1]} ${day}, ${year}`;
}

function formatUpdated(value: string, now: number | null): string {
  if (now == null) return 'Recently added';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Recently added';
  const days = Math.floor((now - date.getTime()) / 86_400_000);
  if (days <= 0) return 'Updated today';
  if (days === 1) return 'Updated 1 day ago';
  if (days < 14) return `Updated ${days} days ago`;
  return `Updated ${formatEventDate(value)}`;
}

function visibleSlots() {
  if (typeof window === 'undefined') return 3;
  if (window.innerWidth >= 1024) return 3;
  if (window.innerWidth >= 640) return 2;
  return 1;
}

function SlideRow({
  count,
  children,
}: {
  count: number;
  children: React.ReactNode;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;

    const update = () => {
      const overflow = el.scrollWidth - el.clientWidth > 8;
      setEdges({
        left: overflow && el.scrollLeft > 8,
        right: overflow && el.scrollLeft + el.clientWidth < el.scrollWidth - 8,
      });
    };

    update();
    const frame = requestAnimationFrame(update);
    el.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, [count]);

  const nudge = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const card = el.querySelector<HTMLElement>('[data-slide]');
    const gap = 16;
    const width = card ? card.getBoundingClientRect().width + gap : el.clientWidth / visibleSlots();
    el.scrollBy({ left: direction * width, behavior: 'smooth' });
  };

  return (
    <div className="relative">
      {edges.left && (
        <button
          type="button"
          aria-label="Show previous"
          onClick={() => nudge(-1)}
          className="absolute top-16 z-10 flex size-10 items-center justify-center rounded-full border border-white/15 bg-[#0c1424]/95 text-white shadow-lg hover:border-emerald-400/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          style={{ left: 8 }}
        >
          <ChevronLeft className="size-5" />
        </button>
      )}
      <div
        ref={scrollerRef}
        className="@container flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      {edges.right && (
        <button
          type="button"
          aria-label="Show next"
          onClick={() => nudge(1)}
          className="absolute top-16 z-10 flex size-10 items-center justify-center rounded-full border border-white/15 bg-[#0c1424]/95 text-white shadow-lg hover:border-emerald-400/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          style={{ right: 8 }}
        >
          <ChevronRight className="size-5" />
        </button>
      )}
    </div>
  );
}

const slideClass = 'w-[100cqw] shrink-0 snap-start sm:w-[calc((100cqw-1rem)/2)] lg:w-[calc((100cqw-2rem)/3)]';

function CardBanner({
  src,
  alt,
  pendingLabel,
}: {
  src?: string | null;
  alt: string;
  pendingLabel?: string;
}) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(src) && !failed;

  return (
    <div className="absolute inset-0 overflow-hidden bg-[#10192b]">
      {showImage ? (
        <Image
          src={src as string}
          alt={alt}
          fill
          unoptimized
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
          className="object-cover"
          onError={() => setFailed(true)}
        />
      ) : pendingLabel ? (
        <div className="absolute inset-0 bg-[linear-gradient(165deg,#152033_0%,#0c1424_55%,#10182a_100%)]">
          <div
            className="absolute inset-0 opacity-80"
            style={{
              backgroundImage:
                'linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)',
              backgroundSize: '26px 26px',
              maskImage: 'radial-gradient(circle at 50% 38%, black, transparent 70%)',
              WebkitMaskImage: 'radial-gradient(circle at 50% 38%, black, transparent 70%)',
            }}
          />
          <div className="absolute -left-10 -top-12 size-40 rounded-full bg-emerald-400/15 blur-3xl" />
          <div className="absolute -right-8 bottom-6 size-28 rounded-full bg-sky-400/10 blur-3xl" />
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 pb-8">
            <span className="flex size-12 items-center justify-center rounded-2xl border border-dashed border-white/20 bg-white/[0.04] text-emerald-200 shadow-[0_8px_30px_rgba(0,0,0,0.25)]">
              <FolderGit2 className="size-5" />
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-200">
              {pendingLabel}
            </span>
          </div>
        </div>
      ) : (
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(16,185,129,0.28),transparent_55%),linear-gradient(160deg,#122033,#0b1220)]" />
      )}
      {pendingLabel && !showImage ? (
        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 to-transparent" />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
      )}
    </div>
  );
}

function PreviewCard({
  href,
  name,
  banner,
  pendingLabel,
  children,
  action,
  flip = false,
}: {
  href: string;
  name: string;
  banner?: string | null;
  pendingLabel?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  flip?: boolean;
}) {
  if (flip) {
    return (
      <FlipBannerCard href={href} name={name} bannerUrl={banner} className="h-80">
        {children}
        <span className="mt-auto inline-flex items-center gap-1 pt-4 text-xs font-semibold text-emerald-300">
          Open <ArrowRight className="size-3.5" />
        </span>
      </FlipBannerCard>
    );
  }

  return (
    <article title={name} className="group flex h-full min-h-80 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c1424] transition-colors hover:border-emerald-400/35">
      <div className="relative h-36 shrink-0">
        <CardBanner src={banner} alt="" pendingLabel={pendingLabel} />
        {action ? <div className="absolute right-3 top-3 z-10">{action}</div> : null}
      </div>
      <Link
        href={href}
        className="flex flex-1 flex-col p-4 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400"
      >
        {children}
        <span className="mt-auto inline-flex items-center gap-1 pt-4 text-xs font-semibold text-emerald-300">
          Open <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
      </Link>
    </article>
  );
}

function SectionHeading({
  icon: Icon,
  title,
  subtitle,
  href,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  subtitle: string;
  href: string;
  action: string;
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-emerald-500/20 bg-emerald-500/10 text-emerald-300">
          <Icon className="size-4" />
        </span>
        <div>
          <h2 className="text-xl font-bold tracking-tight text-white md:text-2xl">{title}</h2>
          <p className="mt-1 text-sm text-slate-400">{subtitle}</p>
        </div>
      </div>
      <Link
        href={href}
        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 px-3.5 py-1.5 text-sm font-medium text-emerald-300 hover:bg-emerald-400/10"
      >
        {action} <ArrowRight className="size-4" />
      </Link>
    </div>
  );
}

function eventLabel(type: string) {
  const value = type.toLowerCase();
  if (value.includes('hack')) return 'Hackathon';
  if (value.includes('workshop')) return 'Workshop';
  return type.replace(/_/g, ' ');
}

function sameCampus(left?: string | null, right?: string | null): boolean {
  return (left || 'MIET').trim().toUpperCase() === (right || 'MIET').trim().toUpperCase();
}

export default function HomePage() {
  const { profile, loading: authLoading } = useAuth();
  const [communities, setCommunities] = useState<Community[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [projects, setProjects] = useState<ShowcaseProject[]>([]);
  const [resources, setResources] = useState<ResourceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
  }, []);

  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;
    Promise.all([
      api<{ ok: boolean; clubs: Community[] }>('/clubs').catch(() => ({ ok: false, clubs: [] as Community[] })),
      api<{ ok: boolean; events: EventRow[] }>('/events').catch(() => ({ ok: false, events: [] as EventRow[] })),
      api<{ ok: boolean; projects: ShowcaseProject[] }>('/showcase/projects').catch(() => ({ ok: false, projects: [] as ShowcaseProject[] })),
      api<{ ok: boolean; resources: ResourceRow[] }>('/resources').catch(() => ({ ok: false, resources: [] as ResourceRow[] })),
    ]).then(([clubs, eventData, projectData, resourceData]) => {
      if (cancelled) return;
      const campus = profile?.college || 'MIET';
      let nextCommunities = clubs.clubs || [];
      let nextEvents = eventData.events || [];
      let nextProjects = projectData.projects || [];
      if (profile?.role === 'student') {
        nextCommunities = nextCommunities.filter((community) => sameCampus(community.college, campus));
        nextEvents = nextEvents.filter((event) => sameCampus(event.college, campus));
        nextProjects = nextProjects.filter((project) => sameCampus(project.authorCollege, campus));
      } else if (profile?.role === 'organizer') {
        nextCommunities = nextCommunities.filter((community) => community.id === profile.club_id);
        nextEvents = nextEvents.filter((event) => event.club_id === profile.club_id && sameCampus(event.college, campus));
        nextProjects = nextProjects.filter((project) => sameCampus(project.authorCollege, campus));
      }
      setCommunities(nextCommunities);
      setEvents(nextEvents);
      setProjects(nextProjects);
      setResources(resourceData.resources || []);
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [authLoading, profile?.role, profile?.college, profile?.club_id]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const upcoming = events.filter((event) => {
    const day = new Date(`${event.date.slice(0, 10)}T12:00:00`).getTime();
    return event.status === 'published' && Number.isFinite(day) && day >= today.getTime();
  });
  const visibleResources = resources.slice(0, 3);

  return (
    <div className="min-h-screen bg-[#050816] text-slate-100">
      <section className="relative overflow-hidden border-b border-white/[0.06] pb-14 pt-14 md:pb-20 md:pt-20">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute -right-10 top-0 h-[28rem] w-[40rem] rounded-full bg-emerald-400/15 blur-[120px]" />
          <div className="absolute right-24 top-24 h-72 w-72 rounded-full bg-cyan-400/10 blur-[90px]" />
          <div className="absolute bottom-0 left-0 h-64 w-80 rounded-full bg-indigo-500/10 blur-[100px]" />
          <div
            className="absolute inset-0 opacity-[0.35]"
            style={{
              backgroundImage: 'radial-gradient(rgba(148,163,184,0.16) 1px, transparent 1px)',
              backgroundSize: '28px 28px',
              maskImage: 'linear-gradient(to bottom, black, transparent 85%)',
            }}
          />
        </div>

        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:px-8">
          <div>
            <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
              Build. Connect. <span className="text-emerald-400">Innovate.</span>
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-400 sm:text-lg">
              Join your college&apos;s developer ecosystem — discover events, connect with communities, access resources and showcase your skills.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link href="/communities" className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-emerald-500 px-5 text-sm font-semibold text-[#06281c] shadow-[0_0_24px_rgba(16,185,129,0.28)] hover:bg-emerald-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-200">
                <UsersRound className="size-4" /> Explore Communities <ArrowRight className="size-4" />
              </Link>
              <Link href="/events" className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-5 text-sm font-semibold text-white hover:bg-white/[0.08] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400">
                <CalendarDays className="size-4" /> View Events
              </Link>
            </div>
            <div className="mt-8 grid grid-cols-2 gap-5 sm:grid-cols-4">
              {[
                { icon: Code2, value: formatCount(events.length), label: 'Events' },
                { icon: UsersRound, value: formatCount(communities.length), label: 'Communities' },
                { icon: FolderGit2, value: formatCount(projects.length), label: 'Projects' },
                { icon: Trophy, value: formatCount(resources.length), label: 'Resources' },
              ].map((item) => (
                <div key={item.label}>
                  <div className="flex items-center gap-2 text-emerald-300">
                    <item.icon className="size-4" />
                    <span className="text-lg font-bold text-white">{loading ? '—' : item.value}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">{item.label}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-xl">
            <Image
              src="/hero-laptop-art.png"
              alt="CampusCoder laptop"
              width={834}
              height={660}
              priority
              unoptimized
              className="h-auto w-full"
            />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <SectionHeading
          icon={UsersRound}
          title="Our Communities"
          subtitle="Explore the different communities in your college"
          href="/communities"
          action="View All Communities"
        />
        {communities.length > 0 ? (
          <SlideRow count={communities.length}>
            {communities.map((community) => (
              <div key={community.id} data-slide className={slideClass}>
                <PreviewCard
                  href={`/communities/${encodeURIComponent(community.slug)}`}
                  name={community.name}
                  banner={community.banner_url}
                  flip
                >
                  <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-300">
                    {community.college || 'Campus'} · {community.category || 'Community'}
                  </p>
                  <h3 className="mt-2 line-clamp-2 text-base font-semibold text-white">{community.name}</h3>
                  <p className="mt-2 line-clamp-4 text-xs leading-relaxed text-slate-300">
                    {community.description || 'Learn. Build. Grow together.'}
                  </p>
                </PreviewCard>
              </div>
            ))}
          </SlideRow>
        ) : (
          <EmptyPanel text={loading ? 'Loading communities…' : 'Communities will appear here once clubs are published.'} href="/communities" action="Open communities" />
        )}
      </section>

      <section className="border-y border-white/[0.06] bg-[#070d18]">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <SectionHeading
            icon={CalendarDays}
            title="Upcoming Events"
            subtitle="Don't miss out on the latest events and opportunities"
            href="/events"
            action="View All Events"
          />
          {upcoming.length > 0 ? (
            <SlideRow count={upcoming.length}>
              {upcoming.map((event) => {
                return (
                  <div key={event.id} data-slide className={slideClass}>
                    <PreviewCard
                      href={`/events/${event.slug}`}
                      name={event.title}
                      banner={event.banner_url || event.club?.banner_url}
                      flip
                    >
                      <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-300">
                        {formatEventDate(event.date)} · {event.mode || 'Campus'}
                      </p>
                      <h3 className="mt-2 line-clamp-2 text-base font-semibold text-white">{event.title}</h3>
                      <p className="mt-2 line-clamp-4 text-xs leading-relaxed text-slate-300">
                        {event.short_description?.trim() || eventLabel(event.event_type)}
                      </p>
                    </PreviewCard>
                  </div>
                );
              })}
            </SlideRow>
          ) : (
            <EmptyPanel text={loading ? 'Loading events…' : 'Nothing is scheduled ahead of today. Past sessions are in the archive.'} href="/events/archive" action="View past events" />
          )}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <SectionHeading
          icon={FolderGit2}
          title="Student Project Showcase"
          subtitle="Explore amazing projects built by our students"
          href="/showcase"
          action="View All Projects"
        />
        {projects.length > 0 ? (
          <SlideRow count={projects.length}>
            {projects.map((project) => {
              const stack = (project.techStack.length ? project.techStack : [project.category]).slice(0, 3);
              return (
                <div key={project.id} data-slide className={slideClass}>
                  <PreviewCard
                    href="/showcase"
                    name={project.title}
                    pendingLabel="Feature pending"
                    action={project.githubUrl ? (
                      <a
                        href={project.githubUrl}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open ${project.title} repository`}
                        className="inline-flex size-9 items-center justify-center rounded-full border border-white/15 text-white hover:border-emerald-400/50 hover:text-emerald-300"
                      >
                        <GithubMark className="size-4" />
                      </a>
                    ) : null}
                  >
                    <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-300">
                      {project.authorName || 'Student'}
                    </p>
                    <h3 className="mt-2 line-clamp-2 text-base font-semibold text-white">{project.title}</h3>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {stack.map((tag) => (
                        <span key={tag} className="rounded-md border border-white/10 px-2 py-0.5 text-[11px] text-slate-300">{tag}</span>
                      ))}
                    </div>
                  </PreviewCard>
                </div>
              );
            })}
          </SlideRow>
        ) : (
          <EmptyPanel text={loading ? 'Loading projects…' : 'Student projects will show up here after the first submissions.'} href="/showcase" action="Open showcase" />
        )}
      </section>

      <section className="border-t border-white/[0.06]">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-14 sm:px-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(280px,0.85fr)] lg:px-8">
          <div>
            <SectionHeading
              icon={BookOpen}
              title="Learning Resources"
              subtitle="Level up your skills with curated resources"
              href="/resources"
              action="View All"
            />
            {visibleResources.length > 0 ? (
              <div className="space-y-3">
                {visibleResources.map((resource) => (
                  <Link key={resource.id} href="/resources" className="flex items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#0c1424] px-4 py-3 hover:border-emerald-400/30">
                    <span className="flex min-w-0 items-center gap-3">
                      <FileText className="size-4 shrink-0 text-sky-300" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-white">{resource.title}</span>
                        <span className="mt-0.5 block truncate text-xs text-slate-500">{resource.description || resource.category}</span>
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-slate-500">{formatUpdated(resource.created_at, now)}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyPanel text={loading ? 'Loading resources…' : 'Resources will appear here once they are published.'} href="/resources" action="Open resources" />
            )}
          </div>

          <div>
            <div className="mb-5 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-amber-400/20 bg-amber-400/10 text-amber-200">
                  <Trophy className="size-4" />
                </span>
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-white md:text-2xl">Leaderboard</h2>
                  <p className="mt-1 text-sm text-slate-400">Top contributors this month</p>
                </div>
              </div>
              <Link href="/leaderboard" className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 px-3.5 py-1.5 text-sm font-medium text-emerald-300 hover:bg-emerald-400/10">
                View All <ArrowRight className="size-4" />
              </Link>
            </div>
            <div className="rounded-2xl border border-dashed border-amber-400/25 bg-amber-400/[0.04] p-6">
              <p className="text-sm font-semibold text-amber-100">Rankings are not live yet</p>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">
                Contributor points will show here once the coding-platform leaderboard is connected.
              </p>
              <Link href="/leaderboard" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-emerald-300 hover:text-emerald-200">
                Open leaderboard <ArrowRight className="size-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0c1424] px-5 py-5 sm:px-8 sm:py-7">
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(105deg,rgba(16,185,129,0.95)_0%,rgba(13,148,136,0.88)_46%,rgba(109,40,217,0.92)_100%)]" />
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_100%_0%,rgba(255,255,255,0.2),transparent_36%)]" />
          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-white ring-1 ring-white/25">
                <Rocket className="size-6" />
              </span>
              <div className="min-w-0">
                <h2 className="text-xl font-bold leading-tight text-white sm:text-2xl">
                  {profile ? 'You are already in.' : 'Be a part of CampusCoder!'}
                </h2>
                <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-white/90">
                  {profile
                    ? 'Pick up your events, communities, and projects from the dashboard.'
                    : "Join your college's developer community today and grow together."}
                </p>
              </div>
            </div>
            <Link
              href={profile ? (profile.role === 'admin' || profile.role === 'organizer' ? '/admin/dashboard' : '/dashboard') : '/signup'}
              className="inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 rounded-full bg-white px-6 text-sm font-semibold text-[#06281c] shadow-lg shadow-black/10 hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:w-auto"
            >
              {profile ? 'Open dashboard' : 'Join Now'} <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

function EmptyPanel({ text, href, action }: { text: string; href: string; action: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/10 bg-[#0c1424]/60 px-5 py-8 text-sm text-slate-400">
      <p>{text}</p>
      <Link href={href} className="mt-3 inline-flex items-center gap-1 font-medium text-emerald-300 hover:text-emerald-200">
        {action} <ArrowRight className="size-4" />
      </Link>
    </div>
  );
}
