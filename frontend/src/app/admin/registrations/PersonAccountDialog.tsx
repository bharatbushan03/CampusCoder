'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { getErrorMessage } from '@/lib/errors';
import { Button } from '@/components/ui/Button';
import { deleteStudent, updateStudent } from '@/app/actions/adminActions';
import StudentForm, { type StudentProfileData } from '@/components/admin/StudentForm';

type RegistrationRow = {
  id: string;
  attendance_status: string;
  registered_at: string;
  events: { title: string } | null;
};

export default function PersonAccountDialog({
  personId,
  mode,
  currentUserId,
  currentRole,
  onMode,
  onClose,
  onSaved,
  onDeleted,
}: {
  personId: string | null;
  mode: 'view' | 'edit';
  currentUserId: string | null;
  currentRole?: string;
  onMode: (mode: 'view' | 'edit') => void;
  onClose: () => void;
  onSaved: (profile: StudentProfileData) => void;
  onDeleted: (id: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState<StudentProfileData | null>(null);
  const [registrations, setRegistrations] = useState<RegistrationRow[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!personId) {
      setProfile(null);
      setRegistrations([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    api<{ ok: boolean; profile: StudentProfileData; registrations: RegistrationRow[] }>(
      `/admin/students/${personId}`,
      { cache: 'no-store' }
    )
      .then((data) => {
        if (cancelled) return;
        setProfile(data.profile);
        setRegistrations(data.registrations || []);
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [personId]);

  if (!personId) return null;

  const isSelf = currentUserId === profile?.id;
  const isGlobalAdmin = currentRole === 'admin';
  const isOrganizer = currentRole === 'organizer';
  const isAnotherAdmin = profile?.role === 'admin' && !isSelf;
  const canEdit = profile
    ? isGlobalAdmin
      ? !isAnotherAdmin
      : isOrganizer
        ? profile.role === 'student'
        : false
    : false;
  const canDelete = Boolean(profile && isGlobalAdmin && !isSelf && profile.role !== 'admin');

  const handleSave = async (payload: {
    full_name: string;
    college: string | null;
    branch: string | null;
    year: string | null;
    role: 'student' | 'admin' | 'organizer';
  }) => {
    if (!profile) return;
    setSaving(true);
    try {
      await updateStudent(profile.id, payload);
      const next = { ...profile, ...payload };
      setProfile(next);
      onSaved(next);
      toast.success('Profile updated');
      onMode('view');
    } catch (err) {
      toast.error('Failed to save profile: ' + getErrorMessage(err));
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!profile || !canDelete) return;
    if (!confirm(`Delete ${profile.full_name || profile.email}? This cannot be undone.`)) return;
    try {
      await deleteStudent(profile.id);
      toast.success('Account deleted');
      onDeleted(profile.id);
      onClose();
    } catch (err) {
      toast.error('Failed to delete: ' + getErrorMessage(err));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-slate-900 pb-4">
          <div>
            <h2 className="text-xl font-bold text-white">{profile?.full_name || 'Account'}</h2>
            <p className="text-xs text-slate-400 mt-1">{profile?.email || 'Loading account'}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-900 hover:text-white" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>

        {loading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-400">
            <Loader2 className="size-4 animate-spin" /> Loading account
          </div>
        ) : error || !profile ? (
          <div className="flex items-center gap-2 rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            <AlertTriangle className="size-4" /> {error || 'Account not found.'}
          </div>
        ) : mode === 'edit' ? (
          <StudentForm
            key={`${profile.id}-${profile.role}-${profile.college}-${profile.branch}-${profile.year}`}
            initialData={profile}
            isSelf={isSelf}
            canEdit={canEdit}
            currentUserRole={currentRole}
            onSubmit={handleSave}
            isSubmitting={saving}
          />
        ) : (
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-2 gap-3">
              <div>
                <dt className="text-[10px] font-mono uppercase tracking-wider text-slate-500">Role</dt>
                <dd className="mt-1 capitalize text-white">{profile.role}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-mono uppercase tracking-wider text-slate-500">College</dt>
                <dd className="mt-1 text-white">{profile.college || '—'}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-mono uppercase tracking-wider text-slate-500">Branch</dt>
                <dd className="mt-1 text-white">{profile.branch || '—'}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-mono uppercase tracking-wider text-slate-500">Year</dt>
                <dd className="mt-1 text-white">{profile.year || '—'}</dd>
              </div>
            </dl>
            <div>
              <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500">Event registrations</p>
              {registrations.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">No event registrations.</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {registrations.map((row) => (
                    <li key={row.id} className="flex items-center justify-between rounded-lg border border-slate-800 px-3 py-2 text-xs">
                      <span className="text-slate-200">{row.events?.title || 'Event'}</span>
                      <span className="font-mono capitalize text-slate-400">{row.attendance_status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {!loading && profile && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-900 pt-4">
            {canDelete ? (
              <Button variant="secondary" onClick={handleDelete} className="text-red-300 hover:text-red-200">
                <Trash2 className="size-4" /> Delete account
              </Button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              {mode === 'edit' ? (
                <Button variant="secondary" onClick={() => onMode('view')}>Back to details</Button>
              ) : canEdit ? (
                <Button variant="primary" onClick={() => onMode('edit')}>Edit profile</Button>
              ) : null}
              <Button variant="secondary" onClick={onClose}>Close</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
