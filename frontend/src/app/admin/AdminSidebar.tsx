'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, LogOut, Menu, X, Zap } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { adminNavGroups, organizerNavGroups } from './nav';

interface AdminSidebarProps {
  role: string;
}

export default function AdminSidebar({ role }: AdminSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const isOrganizer = role === 'organizer';
  const navGroups = isOrganizer ? organizerNavGroups : adminNavGroups;

  useEffect(() => {
    try {
      const saved = localStorage.getItem('cc_admin_sidebar_collapsed');
      if (saved !== null) setCollapsed(saved === 'true');
    } catch {
      // Ignore storage failures.
    }
  }, []);

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('cc_admin_sidebar_collapsed', String(next));
      } catch {
        // Ignore storage failures.
      }
      return next;
    });
  };

  const isLinkActive = (href: string) => {
    if (href === '/admin/dashboard') return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const handleSignOut = async () => {
    try {
      await logout();
      router.push('/');
      router.refresh();
    } catch (error) {
      console.error('Logout error:', error);
    }
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#05070d]/80 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <button
        type="button"
        onClick={() => setMobileOpen(!mobileOpen)}
        className="fixed bottom-6 right-6 z-50 rounded-full bg-emerald-500 p-3 text-[#042016] shadow-lg shadow-emerald-500/30 lg:hidden"
        aria-label={mobileOpen ? 'Close navigation sidebar' : 'Open navigation sidebar'}
      >
        {mobileOpen ? <X className="size-6" /> : <Menu className="size-6" />}
      </button>

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-full flex-col border-r border-white/[0.06] bg-[#080d18] transition-all duration-300 lg:static lg:z-auto ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${collapsed ? 'w-[76px]' : 'w-[248px]'}`}
      >
        <div className={`flex h-16 items-center ${collapsed ? 'justify-center px-2' : 'justify-between px-4'}`}>
          <Link href="/admin/dashboard" className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-sm font-bold text-emerald-400">
              {'</>'}
            </span>
            {!collapsed && <span className="truncate text-[15px] font-semibold tracking-tight text-white">CampusCoder</span>}
          </Link>
          <button
            type="button"
            onClick={toggleCollapse}
          className="hidden rounded-lg p-1.5 text-slate-500 hover:bg-white/[0.04] hover:text-white lg:flex"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}
          </button>
          <button type="button" onClick={() => setMobileOpen(false)} className="text-slate-400 lg:hidden" aria-label="Close sidebar">
            <X className="size-5" />
          </button>
        </div>

        <nav className="mt-2 min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-2">
          {navGroups.map((group) => (
            <div key={group.label}>
              {!collapsed && (
                <p className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  {group.label}
                </p>
              )}
              <div className="space-y-1">
                {group.links.map((link) => {
                  const Icon = link.icon;
                  const active = isLinkActive(link.href);
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={() => setMobileOpen(false)}
                      title={collapsed ? link.label : undefined}
                      className={`flex items-center rounded-xl text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
                        collapsed ? 'justify-center px-0 py-2.5' : 'gap-2.5 px-3 py-2'
                      } ${
                        active
                          ? 'bg-emerald-500 font-semibold text-[#042016] shadow-[0_8px_24px_rgba(16,185,129,0.18)]'
                          : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                      }`}
                    >
                      <Icon className="size-4 shrink-0" />
                      {!collapsed && <span>{link.label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="space-y-1 p-3">
          <div className={`rounded-2xl border border-white/[0.05] bg-white/[0.02] ${collapsed ? 'flex justify-center p-2' : 'px-3 py-3'}`}>
            <div className={`flex items-center ${collapsed ? '' : 'gap-2.5'}`}>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
                <Zap className="size-4" />
              </span>
              {!collapsed && (
                <span>
                  <span className="block text-xs font-semibold text-white">v1.0.0</span>
                  <span className="block text-[11px] text-slate-500">{isOrganizer ? 'Chapter Console' : 'CampusCoder Admin'}</span>
                </span>
              )}
            </div>
            {!collapsed && (
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-emerald-400">
                <span className="size-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
                Online
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            title={collapsed ? 'Sign out' : undefined}
            className={`flex w-full items-center rounded-xl py-2 text-sm text-slate-400 hover:bg-rose-500/10 hover:text-rose-300 ${
              collapsed ? 'justify-center' : 'gap-2.5 px-3'
            }`}
          >
            <LogOut className="size-4" />
            {!collapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
