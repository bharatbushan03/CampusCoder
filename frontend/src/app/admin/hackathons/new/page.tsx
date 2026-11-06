'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Code2 } from 'lucide-react';
import { toast } from 'sonner';
import HackathonForm from '../HackathonForm';
import { createHackathon } from '@/app/actions/adminActions';

export default function NewHackathonPage() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <Link href="/admin/hackathons" className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-emerald-400 font-mono mb-2">
          <ArrowLeft className="size-3" /> Back to hackathons
        </Link>
        <h1 className="text-2xl font-bold text-white font-mono flex items-center gap-2">
          <Code2 className="size-6 text-emerald-400" /> Create hackathon page
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Students register with CampusCoder accounts. If they pick a team of 2+, they must select teammates from the same campus.
        </p>
      </div>
      <HackathonForm
        submitting={submitting}
        onSubmit={async (payload) => {
          setSubmitting(true);
          try {
            await createHackathon(payload as any);
            toast.success('Hackathon page created');
            router.push('/admin/hackathons');
          } catch (err: any) {
            toast.error(err.message || 'Failed to create hackathon');
          } finally {
            setSubmitting(false);
          }
        }}
      />
    </div>
  );
}
