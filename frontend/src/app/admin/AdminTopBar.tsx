'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell, ChevronDown, LogOut, Search } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { adminNavGroups, organizerNavGroups, type AdminNavLink } from './nav';

function initialsFor(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || 'AD';
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || name;
}

export default function AdminTopBar({
  email,
  role,
  fullName,
}: {
  email: string;
  role: string;
  fullName?: string | null;
}) {
  const router = useRouter();
  const { logout, profile } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const paletteRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);

  const displayName = profile?.full_name || fullName || email.split('@')[0] || 'Admin';
  const groups = role === 'organizer' ? organizerNavGroups : adminNavGroups;
  const links = useMemo(() => groups.flatMap((group) => group.links), [groups]);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return links;
    return links.filter((link) => link.label.toLowerCase().includes(needle));
  }, [links, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, searchOpen]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!paletteRef.current?.contains(target)) setSearchOpen(false);
      if (!menuRef.current?.contains(target)) {
        setMenuOpen(false);
        setAlertsOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, []);

  const go = (link: AdminNavLink) => {
    setSearchOpen(false);
    setQuery('');
    router.push(link.href);
  };

  const onSearchKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, Math.max(results.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && results[activeIndex]) {
      event.preventDefault();
      go(results[activeIndex]);
    } else if (event.key === 'Escape') {
      setSearchOpen(false);
      searchRef.current?.blur();
    }
  };

  const signOut = async () => {
    try {
      await logout();
      router.push('/');
      router.refresh();
    } catch (error) {
      console.error('Logout error:', error);
    }
  };

  return (
    <header className="relative z-30 flex h-16 shrink-0 items-center gap-3 border-b border-white/[0.05] bg-[#070b14]/80 px-4 backdrop-blur-md sm:px-6">
      <div ref={paletteRef} className="relative mx-auto w-full max-w-xl">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
        <input
          ref={searchRef}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setSearchOpen(true);
          }}
          onFocus={() => setSearchOpen(true)}
          onKeyDown={onSearchKey}
          placeholder="Search anything... (Ctrl + K)"
          aria-label="Search admin pages"
          className="h-10 w-full rounded-full border border-white/[0.06] bg-[#0c1322] pl-11 pr-4 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-emerald-500/40 focus:ring-2 focus:ring-emerald-500/15"
        />
        {searchOpen && (
          <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-30 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c1424] shadow-2xl">
            {results.length === 0 ? (
              <p className="px-4 py-3 text-sm text-slate-500">No matching pages.</p>
            ) : (
              <ul className="max-h-72 overflow-y-auto py-1.5">
                {results.map((link, index) => {
                  const Icon = link.icon;
                  return (
                    <li key={link.href}>
                      <button
                        type="button"
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => go(link)}
                        className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm ${
                          index === activeIndex ? 'bg-emerald-500/10 text-emerald-300' : 'text-slate-300'
                        }`}
                      >
                        <Icon className="size-4 shrink-0" />
                        {link.label}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      <div ref={menuRef} className="flex shrink-0 items-center gap-2">
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setAlertsOpen((open) => !open);
              setMenuOpen(false);
            }}
            className="relative flex size-10 items-center justify-center rounded-full text-slate-300 hover:bg-white/[0.05] hover:text-white"
            aria-label="Notifications"
          >
            <Bell className="size-5" />
          </button>
          {alertsOpen && (
            <div className="absolute right-0 top-[calc(100%+8px)] z-30 w-64 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c1424] p-1.5 shadow-2xl">
              <p className="px-2.5 py-2 text-[11px] font-medium uppercase tracking-wider text-slate-500">No new alerts</p>
              <Link href="/admin/announcements" onClick={() => setAlertsOpen(false)} className="block rounded-xl px-2.5 py-2 text-sm text-slate-200 hover:bg-white/[0.04]">
                Announcements
              </Link>
              <Link href="/admin/registrations" onClick={() => setAlertsOpen(false)} className="block rounded-xl px-2.5 py-2 text-sm text-slate-200 hover:bg-white/[0.04]">
                New registrations
              </Link>
            </div>
          )}
        </div>

        <div className="relative">
        <button
          type="button"
          onClick={() => {
            setMenuOpen((open) => !open);
            setAlertsOpen(false);
          }}
          className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-white/[0.04]"
          aria-label="Account menu"
        >
          <span className="flex size-9 items-center justify-center rounded-full bg-emerald-500 text-xs font-bold text-[#042016]">
            {initialsFor(displayName)}
          </span>
          <span className="hidden text-sm font-medium text-slate-100 sm:block">{firstName(displayName)}</span>
          <ChevronDown className="hidden size-4 text-slate-400 sm:block" />
        </button>
        {menuOpen && (
          <div className="absolute right-0 top-[calc(100%+8px)] z-30 w-56 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c1424] p-1.5 shadow-2xl">
            <div className="px-2.5 py-2">
              <p className="truncate text-sm font-medium text-white">{displayName}</p>
              <p className="truncate text-xs text-slate-500">{email}</p>
              <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-400">{role}</p>
            </div>
            <button
              type="button"
              onClick={signOut}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-sm text-slate-300 hover:bg-rose-500/10 hover:text-rose-300"
            >
              <LogOut className="size-4" />
              Sign out
            </button>
          </div>
        )}
        </div>
      </div>
    </header>
  );
}
