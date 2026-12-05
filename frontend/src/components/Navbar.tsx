'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, Menu, X, LogOut, LayoutDashboard, ShieldAlert, Search } from 'lucide-react';
import { Button } from './ui/Button';
import { useAuth } from '@/lib/auth';

const navLinks = [
  { label: 'Home', href: '/' },
  { label: 'Communities', href: '/communities' },
  { label: 'Events', href: '/events' },
  { label: 'Resources', href: '/resources' },
  { label: 'Showcase', href: '/showcase' },
  { label: 'Leaderboard', href: '/leaderboard' },
  { label: 'About', href: '/about' },
];

const eventMenu = [
  { label: 'Sprints', href: '/events?type=coding_session' },
  { label: 'Workshops', href: '/workshops' },
  { label: 'Archive', href: '/events/archive' },
  { label: 'Coding Challenges', href: '/events?type=challenge' },
  { label: 'Hackathons', href: '/hackathons' },
];

const resourceMenu = [
  { label: 'Curated Library', href: '/resources?tab=all' },
  { label: 'Competitions Arena', href: '/resources?tab=competitions' },
  { label: 'Semester Notes', href: '/resources?tab=notes' },
];

function NavMenu({
  label,
  href,
  active,
  open,
  onOpenChange,
  items,
  isItemActive,
  onNavigate,
}: {
  label: string;
  href: string;
  active: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: { label: string; href: string }[];
  isItemActive: (href: string) => boolean;
  onNavigate: (href: string) => void;
}) {
  return (
    <div
      className="relative"
      onMouseEnter={() => onOpenChange(true)}
      onMouseLeave={() => onOpenChange(false)}
      onFocus={() => onOpenChange(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) onOpenChange(false);
      }}
    >
      <Link
        href={href}
        aria-expanded={open}
        aria-haspopup="menu"
        className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors ${
          active
            ? 'bg-emerald-500 text-[#06281c]'
            : 'text-slate-300 hover:text-white'
        }`}
      >
        {label}
        <ChevronDown className={`size-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </Link>
      {open && (
        <div className="absolute left-0 top-full z-[70] pt-2">
          <div role="menu" className="min-w-52 rounded-xl border border-white/[0.09] bg-[#0c1424] p-1.5 shadow-2xl">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                role="menuitem"
                onClick={() => {
                  onOpenChange(false);
                  onNavigate(item.href);
                }}
                className={`block rounded-lg px-3 py-2 text-sm ${
                  isItemActive(item.href)
                    ? 'bg-emerald-500/15 text-emerald-200'
                    : 'text-slate-200 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export const Navbar: React.FC = React.memo(function Navbar() {
  const [isOpen, setIsOpen] = useState(false);
  const [eventsOpen, setEventsOpen] = useState(false);
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [locationSearch, setLocationSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const { user, profile, loading, logout } = useAuth();

  const pathname = usePathname();
  const router = useRouter();

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const isEventsActive = isActive('/events') || isActive('/workshops') || isActive('/hackathons');
  const isResourcesActive = isActive('/resources') || isActive('/notes');

  const isEventItemActive = (href: string) => {
    const url = new URL(href, 'http://localhost');
    const type = url.searchParams.get('type');
    if (type) {
      return pathname === '/events' && new URLSearchParams(locationSearch).get('type') === type;
    }
    return pathname === url.pathname || pathname.startsWith(`${url.pathname}/`);
  };

  const isResourceItemActive = (href: string) => {
    const tab = new URL(href, 'http://localhost').searchParams.get('tab');
    const params = new URLSearchParams(locationSearch);
    const current = params.get('tab') || params.get('category');
    if (tab === 'notes' && isActive('/notes')) return true;
    if (tab === 'all') return pathname === '/resources' && (!current || current === 'all');
    return pathname === '/resources' && current === tab;
  };

  const rememberQuery = (href: string) => {
    setLocationSearch(href.includes('?') ? href.slice(href.indexOf('?')) : '');
  };

  useEffect(() => {
    setLocationSearch(window.location.search);
  }, [pathname]);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [dropdownOpen]);

  const handleLogout = async () => {
    try {
      await logout();
      setDropdownOpen(false);
      router.push('/login');
      router.refresh();
    } catch (err) {
      console.warn('Signout error:', err);
    }
  };

  const getInitial = () => {
    if (profile?.full_name?.trim()) {
      return profile.full_name.trim()[0].toUpperCase();
    }
    return user?.email?.[0]?.toUpperCase() || 'C';
  };

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const query = searchQuery.trim();
    setSearchOpen(false);
    router.push(query ? `/events?q=${encodeURIComponent(query)}` : '/events');
  };

  const isStaff = profile?.role === 'admin' || profile?.role === 'organizer';

  if (pathname.startsWith('/admin')) return null;

  return (
    <header
      className={`sticky top-0 z-50 w-full border-b transition-all duration-200 ${
        scrolled
          ? 'border-white/[0.08] bg-[#050816]/90 py-1 backdrop-blur-xl'
          : 'border-white/[0.05] bg-[#050816]/80 py-1.5 backdrop-blur-md'
      }`}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-14 items-center justify-between gap-4">
          <Link href="/" className="flex shrink-0 items-center gap-2.5 group">
            <span className="flex size-8 items-center justify-center rounded-lg bg-emerald-500 text-[#06281c] shadow-[0_0_18px_rgba(16,185,129,0.35)]">
              <span className="font-mono text-[11px] font-black leading-none">&lt;/&gt;</span>
            </span>
            <span className="hidden text-[15px] font-semibold tracking-tight text-white sm:block">
              CampusCoder
            </span>
          </Link>

          <nav className="hidden min-w-0 items-center gap-0.5 lg:flex">
            {navLinks.map((link) => {
              if (link.href === '/events') {
                return (
                  <NavMenu
                    key={link.href}
                    label={link.label}
                    href={link.href}
                    active={isEventsActive}
                    open={eventsOpen}
                    onOpenChange={(open) => {
                      setEventsOpen(open);
                      if (open) setResourcesOpen(false);
                    }}
                    items={eventMenu}
                    isItemActive={isEventItemActive}
                    onNavigate={rememberQuery}
                  />
                );
              }
              if (link.href === '/resources') {
                return (
                  <NavMenu
                    key={link.href}
                    label={link.label}
                    href={link.href}
                    active={isResourcesActive}
                    open={resourcesOpen}
                    onOpenChange={(open) => {
                      setResourcesOpen(open);
                      if (open) setEventsOpen(false);
                    }}
                    items={resourceMenu}
                    isItemActive={isResourceItemActive}
                    onNavigate={rememberQuery}
                  />
                );
              }
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors ${
                    isActive(link.href)
                      ? 'bg-emerald-500 text-[#06281c]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            {searchOpen ? (
              <form onSubmit={submitSearch} className="hidden items-center sm:flex">
                <input
                  autoFocus
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  onBlur={() => {
                    if (!searchQuery.trim()) setSearchOpen(false);
                  }}
                  placeholder="Search events"
                  aria-label="Search events"
                  className="h-9 w-40 rounded-full border border-white/10 bg-[#0c1424] px-3 text-xs text-white outline-none placeholder:text-slate-500 focus:border-emerald-400/40 lg:w-48"
                />
              </form>
            ) : (
              <button
                type="button"
                aria-label="Search events"
                onClick={() => setSearchOpen(true)}
                className="hidden size-9 items-center justify-center rounded-full text-slate-300 hover:bg-white/[0.05] hover:text-white sm:flex"
              >
                <Search className="size-4" />
              </button>
            )}

            {loading ? (
              <div className="size-9 rounded-full bg-white/[0.06] animate-pulse" />
            ) : user ? (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  aria-expanded={dropdownOpen}
                  aria-haspopup="menu"
                  aria-label="Open account menu"
                  onClick={() => setDropdownOpen((open) => !open)}
                  className="flex size-9 items-center justify-center overflow-hidden rounded-full bg-emerald-500 text-sm font-bold text-[#06281c] ring-2 ring-emerald-400/30 transition-transform hover:scale-105"
                >
                  {profile?.avatar_url ? (
                    <Image
                      src={profile.avatar_url}
                      alt={profile.full_name || 'Profile'}
                      width={36}
                      height={36}
                      unoptimized
                      className="size-9 rounded-full object-cover"
                    />
                  ) : (
                    getInitial()
                  )}
                </button>

                <AnimatePresence>
                  {dropdownOpen && (
                    <motion.div
                      role="menu"
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.96 }}
                      transition={{ duration: 0.15, ease: 'easeOut' }}
                      className="absolute right-0 z-[70] mt-2.5 w-60 rounded-xl border border-white/[0.09] bg-[#0c1424] p-1.5 shadow-2xl"
                    >
                      <div className="px-3 py-2">
                        <p className="truncate text-sm font-medium text-white">{profile?.full_name || 'Your account'}</p>
                        <p className="truncate text-xs text-slate-500">{user.email}</p>
                      </div>
                      <Link
                        href="/dashboard"
                        role="menuitem"
                        onClick={() => setDropdownOpen(false)}
                        className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-slate-200 hover:bg-white/[0.06] hover:text-white"
                      >
                        <LayoutDashboard className="size-4 text-emerald-300" /> My Dashboard
                      </Link>
                      {isStaff && (
                        <Link
                          href="/admin/dashboard"
                          role="menuitem"
                          onClick={() => setDropdownOpen(false)}
                          className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-slate-200 hover:bg-white/[0.06] hover:text-white"
                        >
                          <ShieldAlert className="size-4 text-emerald-300" /> {profile?.role === 'organizer' ? 'Chapter console' : 'Admin console'}
                        </Link>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleLogout}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm text-red-300 hover:bg-red-500/10"
                      >
                        <LogOut className="size-4" /> Logout
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ) : (
              <div className="hidden items-center gap-2 sm:flex">
                <Link href="/login">
                  <Button variant="ghost" size="sm">Login</Button>
                </Link>
                <Link href="/signup">
                  <Button variant="primary" size="sm">Join Community</Button>
                </Link>
              </div>
            )}

            <button
              type="button"
              aria-label={isOpen ? 'Close navigation menu' : 'Open navigation menu'}
              onClick={() => setIsOpen(!isOpen)}
              className="flex size-9 items-center justify-center rounded-full border border-white/[0.08] bg-[#0c1424] text-slate-300 hover:text-white lg:hidden"
            >
              {isOpen ? <X className="size-4" /> : <Menu className="size-4" />}
            </button>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            className="overflow-hidden border-t border-white/[0.07] bg-[#050816]/98 backdrop-blur-xl lg:hidden"
          >
            <div className="space-y-1 px-4 py-4">
              <form onSubmit={submitSearch} className="mb-3">
                <input
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search events"
                  aria-label="Search events"
                  className="h-10 w-full rounded-full border border-white/10 bg-[#0c1424] px-4 text-sm text-white outline-none placeholder:text-slate-500"
                />
              </form>
              {navLinks.map((link) => (
                <div key={link.href}>
                  <Link
                    href={link.href}
                    onClick={() => setIsOpen(false)}
                    className={`flex items-center rounded-full px-3 py-2 text-sm font-medium ${
                      (link.href === '/events' ? isEventsActive : link.href === '/resources' ? isResourcesActive : isActive(link.href))
                        ? 'bg-emerald-500 text-[#06281c]'
                        : 'text-slate-300 hover:bg-white/[0.04] hover:text-white'
                    }`}
                  >
                    {link.label}
                  </Link>
                  {(link.href === '/events' || link.href === '/resources') && (
                    <div className="ml-3 mt-1 space-y-0.5 border-l border-white/10 pl-3">
                      {(link.href === '/events' ? eventMenu : resourceMenu).map((item) => (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => setIsOpen(false)}
                          className={`block rounded-full px-3 py-1.5 text-sm ${
                            (link.href === '/events' ? isEventItemActive(item.href) : isResourceItemActive(item.href))
                              ? 'text-emerald-300'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {item.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {!user && (
                <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-white/[0.07] pt-4">
                  <Link href="/login" onClick={() => setIsOpen(false)}>
                    <Button variant="outline" size="sm" className="w-full">Login</Button>
                  </Link>
                  <Link href="/signup" onClick={() => setIsOpen(false)}>
                    <Button variant="primary" size="sm" className="w-full">Join</Button>
                  </Link>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
});
