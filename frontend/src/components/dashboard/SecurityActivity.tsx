'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ShieldAlert, ShieldCheck, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { api } from '@/lib/api';
import { toast } from 'sonner';

type SecurityAction =
  | 'login_success'
  | 'login_failure'
  | 'logout'
  | 'profile_update'
  | 'password_reset'
  | 'password_reset_requested'
  | 'avatar_update'
  | 'session_revoked';

interface SecurityEvent {
  id: string;
  action: SecurityAction;
  at: string;
  ipHint: string;
  clientHint: string;
}

const LABELS: Record<SecurityAction, string> = {
  login_success: 'Signed in',
  login_failure: 'Failed sign-in',
  logout: 'Signed out',
  profile_update: 'Profile updated',
  password_reset: 'Password changed',
  password_reset_requested: 'Password reset requested',
  avatar_update: 'Profile photo changed',
  session_revoked: 'Session ended from this device',
};

type Filter = 'all' | 'sign-ins' | 'account';

function matches(filter: Filter, action: SecurityAction) {
  if (filter === 'all') return true;
  if (filter === 'sign-ins') return action === 'login_success' || action === 'login_failure' || action === 'logout' || action === 'session_revoked';
  return action === 'profile_update' || action === 'password_reset' || action === 'password_reset_requested' || action === 'avatar_update';
}

function formatWhen(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function SecurityActivity({ onSessionRevoked }: { onSessionRevoked: () => Promise<void> }) {
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [loading, setLoading] = useState(true);
  const [revoking, setRevoking] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await api<{ ok: boolean; events: SecurityEvent[] }>('/me/security');
      setEvents(data.events || []);
    } catch (err) {
      console.error('Security activity load failed:', err);
      toast.error('Could not load account activity');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const visible = useMemo(() => events.filter((event) => matches(filter, event.action)), [events, filter]);
  const failedRecently = events.some((event) => {
    if (event.action !== 'login_failure') return false;
    return Date.now() - new Date(event.at).getTime() < 24 * 60 * 60 * 1000;
  });

  const revoke = async () => {
    setRevoking(true);
    try {
      await api('/me/security/revoke', { method: 'POST' });
      await onSessionRevoked();
    } catch (err) {
      console.error('Session revoke failed:', err);
      toast.error('Could not end this session');
      setRevoking(false);
    }
  };

  return (
    <Card className="border-slate-800/60 bg-slate-900/20 p-6 md:p-8 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            {failedRecently ? <ShieldAlert className="size-4 text-amber-400" /> : <ShieldCheck className="size-4 text-emerald-400" />}
            <h2 className="text-[10px] font-mono font-bold uppercase tracking-[0.2em] text-slate-400">Account activity</h2>
          </div>
          <p className="text-sm text-slate-400 max-w-xl">
            Sign-ins, password changes, and profile edits on your account. Addresses are shortened so this list can be reviewed without storing a full IP.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-2 text-xs font-mono text-slate-400 hover:text-emerald-400"
        >
          <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {failedRecently && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-amber-100">A sign-in failed on this account in the last day. If that was not you, end this session and reset the password.</p>
          <Link href="/forgot-password" className="text-xs font-mono text-amber-200 underline shrink-0">Reset password</Link>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {([
          ['all', 'All'],
          ['sign-ins', 'Sign-ins'],
          ['account', 'Account changes'],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono border ${
              filter === id
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                : 'text-slate-400 border-slate-800 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && events.length === 0 ? (
        <p className="text-sm text-slate-500 font-mono">Loading activity…</p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-slate-500">Nothing in this view yet. New sign-ins and profile changes will show up here.</p>
      ) : (
        <ul className="divide-y divide-slate-800/80">
          {visible.map((event) => (
            <li key={event.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <div>
                <p className={`text-sm font-medium ${event.action === 'login_failure' ? 'text-amber-300' : 'text-slate-200'}`}>
                  {LABELS[event.action] || event.action}
                </p>
                <p className="text-[11px] font-mono text-slate-500">{event.clientHint} · {event.ipHint}</p>
              </div>
              <p className="text-[11px] font-mono text-slate-500">{formatWhen(event.at)}</p>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-3 pt-1">
        <Button type="button" variant="outline" size="sm" onClick={() => void revoke()} isLoading={revoking}>
          This wasn&apos;t me — sign out
        </Button>
      </div>
    </Card>
  );
}
