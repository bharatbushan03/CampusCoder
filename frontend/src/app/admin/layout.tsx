import React from 'react';
import { redirect } from 'next/navigation';
import { serverApi } from '@/lib/serverApi';
import AdminSidebar from './AdminSidebar';
import AdminTopBar from './AdminTopBar';

type MeResponse = {
  ok: boolean;
  user: { id: string; email?: string };
  profile: {
    id: string;
    email?: string | null;
    role: string;
    full_name?: string | null;
    club_id?: string | null;
    club?: { id: string; name: string; slug: string; category?: string } | null;
  } | null;
};

export const dynamic = 'force-dynamic';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let me: MeResponse | null = null;
  
  try {
    me = await serverApi<MeResponse>('/auth/me');
  } catch {
    // Fall through to redirect
  }

  if (!me?.user) {
    redirect('/login?redirect=/admin/dashboard');
  }

  const profile = me.profile;
  if (!profile || (profile.role !== 'admin' && profile.role !== 'organizer')) {
    redirect('/');
  }

  const email = me.user.email || profile.email || '';

  return (
    <div className="fixed inset-0 z-40 flex overflow-hidden bg-[#070b14] text-slate-100">
      <AdminSidebar role={profile.role} />
      <div className="flex min-w-0 flex-1 flex-col">
        <AdminTopBar email={email} role={profile.role} fullName={profile.full_name} />
        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}