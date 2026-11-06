'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Code2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import HackathonForm from '../../HackathonForm';
import { updateHackathon } from '@/app/actions/adminActions';
import type { Hackathon } from '@/types/hackathons';

export default function EditHackathonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [hackathon, setHackathon] = useState<Hackathon | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api<{ ok: boolean; hackathon: Hackathon }>(`/admin/hackathons/${id}`)
      .then((data) => setHackathon(data.hackathon))
      .catch((err) => toast.error(err.message || 'Failed to load hackathon'));
  }, [id]);

  if (!hackathon) {
    return <p className="text-sm text-slate-400">Loading hackathon…</p>;
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <Link href="/admin/hackathons" className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-emerald-400 font-mono mb-2">
          <ArrowLeft className="size-3" /> Back to hackathons
        </Link>
        <h1 className="text-2xl font-bold text-white font-mono flex items-center gap-2">
          <Code2 className="size-6 text-emerald-400" /> Edit {hackathon.title}
        </h1>
      </div>
      <HackathonForm
        initial={hackathon}
        submitting={submitting}
        onSubmit={async (payload) => {
          setSubmitting(true);
          try {
            await updateHackathon(id, payload as any);
            toast.success('Hackathon updated');
            router.push(`/admin/hackathons/${id}`);
          } catch (err: any) {
            toast.error(err.message || 'Failed to update hackathon');
          } finally {
            setSubmitting(false);
          }
        }}
      />
    </div>
  );
}
