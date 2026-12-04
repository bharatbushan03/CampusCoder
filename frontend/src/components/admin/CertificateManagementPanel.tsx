'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import { Award, FileUp, Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

type CertificateKind = 'event' | 'hackathon';

type CertificateState = {
  ok: boolean;
  title: string;
  status: string;
  certificate_count: number;
  template: {
    url: string;
    name_x: number;
    name_y: number;
    name_font_size_percent: number;
    name_color: string;
  } | null;
};

export function CertificateManagementPanel({ kind, id }: { kind: CertificateKind; id: string }) {
  const [settings, setSettings] = useState<CertificateState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [localPreview, setLocalPreview] = useState('');
  const [nameX, setNameX] = useState(50);
  const [nameY, setNameY] = useState(60);
  const [fontSizePercent, setFontSizePercent] = useState(4);
  const [nameColor, setNameColor] = useState('#111827');
  const [previewDimensions, setPreviewDimensions] = useState({ width: 1200, height: 800 });
  const templateUrl = localPreview || settings?.template?.url || '';

  const load = async () => {
    try {
      const data = await api<CertificateState>(`/admin/certificates/${kind}/${id}`);
      setSettings(data);
      if (data.template) {
        setNameX(data.template.name_x);
        setNameY(data.template.name_y);
        setFontSizePercent(data.template.name_font_size_percent);
        setNameColor(data.template.name_color);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load certificate settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [kind, id]);

  useEffect(() => () => {
    if (localPreview) URL.revokeObjectURL(localPreview);
  }, [localPreview]);

  const handleFile = (selectedFile: File | null) => {
    if (localPreview) URL.revokeObjectURL(localPreview);
    setFile(selectedFile);
    setLocalPreview(selectedFile ? URL.createObjectURL(selectedFile) : '');
  };

  const saveTemplate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file && !settings?.template) {
      toast.error('Choose a PNG or JPG template first.');
      return;
    }
    setSaving(true);
    try {
      const formData = new FormData();
      if (file) formData.append('file', file);
      formData.append('name_x', String(nameX));
      formData.append('name_y', String(nameY));
      formData.append('name_font_size_percent', String(fontSizePercent));
      formData.append('name_color', nameColor);

      const response = await fetch(`/api/admin/certificates/${kind}/${id}/template`, {
        method: 'PUT',
        body: formData,
        credentials: 'include',
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || 'Failed to save certificate template.');

      setFile(null);
      if (localPreview) URL.revokeObjectURL(localPreview);
      setLocalPreview('');
      toast.success('Certificate template saved.');
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save certificate template.');
    } finally {
      setSaving(false);
    }
  };

  const issueCertificates = async () => {
    if (!window.confirm('Issue one personalized certificate to each attendee marked as attended?')) return;
    setIssuing(true);
    try {
      const result = await api<{
        issued_count: number;
        already_issued_count: number;
        email_count: number;
      }>(`/admin/certificates/${kind}/${id}/issue`, { method: 'POST' });
      toast.success(
        `${result.issued_count} certificate(s) issued. ${result.email_count} individual email(s) queued.`
      );
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to issue certificates.');
    } finally {
      setIssuing(false);
    }
  };

  if (loading) {
    return (
      <Card className="flex items-center gap-2 border-slate-800 bg-slate-900/40 p-5 text-sm text-slate-400">
        <Loader2 className="size-4 animate-spin" /> Loading certificate settings…
      </Card>
    );
  }

  return (
    <Card className="space-y-5 border-emerald-500/20 bg-slate-900/40 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Award className="size-5 text-emerald-300" /> Participant certificates
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Upload a PNG/JPG design, position the attendee name, then issue one private certificate per attendee.
          </p>
        </div>
        <span className="rounded-full border border-slate-700 px-2.5 py-1 text-xs text-slate-300">
          {settings?.certificate_count || 0} already issued
        </span>
      </div>

      <form onSubmit={saveTemplate} className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(260px,0.7fr)]">
        <div className="space-y-3">
          <label className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-700 bg-slate-950/60 px-4 py-3 text-sm text-slate-300 hover:border-emerald-400/40">
            <FileUp className="size-4 text-emerald-300" />
            {file?.name || 'Choose a PNG or JPG certificate template (max 5 MB)'}
            <input
              type="file"
              accept="image/png,image/jpeg"
              className="sr-only"
              onChange={(event) => handleFile(event.target.files?.[0] || null)}
            />
          </label>

          {templateUrl ? (
            <div className="relative mx-auto w-full overflow-hidden rounded-lg border border-slate-700 bg-white [container-type:inline-size]">
              <Image
                src={templateUrl}
                alt="Certificate template preview"
                width={previewDimensions.width}
                height={previewDimensions.height}
                unoptimized
                onLoad={(event) => {
                  const image = event.currentTarget;
                  setPreviewDimensions({ width: image.naturalWidth, height: image.naturalHeight });
                }}
                className="block h-auto w-full"
              />
              <span
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap font-bold"
                style={{
                  left: `${nameX}%`,
                  top: `${nameY}%`,
                  color: nameColor,
                  fontSize: `${fontSizePercent}cqw`,
                }}
              >
                Participant Name
              </span>
            </div>
          ) : (
            <div className="flex aspect-[1.414/1] items-center justify-center rounded-lg border border-dashed border-slate-700 bg-slate-950/50 text-sm text-slate-500">
              Template preview will appear here
            </div>
          )}
        </div>

        <div className="space-y-4">
          <label className="block space-y-1.5">
            <span className="flex justify-between text-xs text-slate-400">
              <span>Name position (horizontal)</span><span>{nameX}%</span>
            </span>
            <input type="range" min="0" max="100" value={nameX} onChange={(event) => setNameX(Number(event.target.value))} className="w-full accent-emerald-400" />
          </label>
          <label className="block space-y-1.5">
            <span className="flex justify-between text-xs text-slate-400">
              <span>Name position (vertical)</span><span>{nameY}%</span>
            </span>
            <input type="range" min="0" max="100" value={nameY} onChange={(event) => setNameY(Number(event.target.value))} className="w-full accent-emerald-400" />
          </label>
          <label className="block space-y-1.5">
            <span className="flex justify-between text-xs text-slate-400">
              <span>Name size</span><span>{fontSizePercent}% of template width</span>
            </span>
            <input type="range" min="1" max="10" step="0.5" value={fontSizePercent} onChange={(event) => setFontSizePercent(Number(event.target.value))} className="w-full accent-emerald-400" />
          </label>
          <label className="flex items-center justify-between gap-3 text-xs text-slate-400">
            Name color
            <input type="color" value={nameColor} onChange={(event) => setNameColor(event.target.value)} className="size-9 cursor-pointer rounded border-0 bg-transparent" />
          </label>
          <Button type="submit" variant="outline" isLoading={saving} className="w-full">
            Save template and placement
          </Button>

          <div className="border-t border-slate-800 pt-4">
            <p className="text-xs leading-relaxed text-slate-400">
              Certificates can be issued once the {kind} is marked completed. Only participants marked attended receive one.
            </p>
            <Button
              type="button"
              onClick={issueCertificates}
              isLoading={issuing}
              disabled={!settings?.template || settings.status !== 'completed'}
              className="mt-3 w-full gap-2"
            >
              <Send className="size-4" /> Issue certificates and email attendees
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}
