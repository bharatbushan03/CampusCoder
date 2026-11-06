'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Code2, Plus, Search, Trash2, Users, FileText } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { api } from '@/lib/api';
import { deleteHackathon } from '@/app/actions/adminActions';
import { toast } from 'sonner';
import { getMockHackathons } from '@/data/mockHackathons';
import type { Hackathon } from '@/types/hackathons';

export default function AdminHackathonsPage() {
  const [hackathons, setHackathons] = useState<Hackathon[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ ok: boolean; hackathons: Hackathon[] }>('/admin/hackathons');
      if (data.hackathons && data.hackathons.length > 0) {
        setHackathons(data.hackathons);
      } else {
        setHackathons(getMockHackathons());
      }
    } catch {
      setHackathons(getMockHackathons());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return hackathons;
    return hackathons.filter((h) =>
      [h.title, h.slug, h.college, h.status].join(' ').toLowerCase().includes(q)
    );
  }, [hackathons, search]);

  const handleDelete = async (hackathon: Hackathon) => {
    if (!window.confirm(`Delete "${hackathon.title}" and all of its teams?`)) return;
    try {
      await deleteHackathon(hackathon.id);
      toast.success('Hackathon deleted');
      load();
    } catch (err: any) {
      toast.error(err.message || 'Delete failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white font-mono flex items-center gap-2">
            <Code2 className="size-6 text-emerald-400" /> Hackathons
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Create campus hackathon pages, manage team registration, and upload problem statements ahead of release time.
          </p>
        </div>
        <Link href="/admin/hackathons/new">
          <Button size="sm" className="font-mono">
            <Plus className="size-4" /> New hackathon
          </Button>
        </Link>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-500" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search title, campus, slug..."
          className="w-full pl-10 rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white"
        />
      </div>

      {loading ? (
        <Card className="p-8 text-sm text-slate-400">Loading hackathons…</Card>
      ) : filtered.length === 0 ? (
        <Card className="p-8 text-sm text-slate-400">No hackathons yet. Create the first page for your campus.</Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((h) => (
            <Card key={h.id} className="p-4 bg-slate-900/50 border-slate-800 flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-white font-semibold">{h.title}</p>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded border border-slate-700 text-slate-300">
                    {h.status}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1 font-mono">
                  {h.college} · teams {h.min_team_size}-{h.max_team_size} · /hackathons/{h.slug}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href={`/admin/hackathons/${h.id}`}>
                  <Button size="sm" variant="secondary" className="font-mono text-xs">
                    <Users className="size-3.5" /> Teams & PS
                  </Button>
                </Link>
                <Link href={`/admin/hackathons/${h.id}/edit`}>
                  <Button size="sm" variant="outline" className="font-mono text-xs">
                    <FileText className="size-3.5" /> Edit
                  </Button>
                </Link>
                <Button size="sm" variant="danger" className="font-mono text-xs" onClick={() => handleDelete(h)}>
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
