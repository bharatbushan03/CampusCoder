alter table public.hackathon_team_members
  add column if not exists attendance_status text not null default 'registered'
  check (attendance_status in ('registered', 'attended', 'absent'));

create table if not exists public.certificate_templates (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events(id) on delete cascade,
  hackathon_id uuid references public.hackathons(id) on delete cascade,
  storage_path text not null,
  name_x numeric not null default 50 check (name_x between 0 and 100),
  name_y numeric not null default 60 check (name_y between 0 and 100),
  name_font_size_percent numeric not null default 4 check (name_font_size_percent between 1 and 10),
  name_color text not null default '#111827' check (name_color ~ '^#[0-9A-Fa-f]{6}$'),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  constraint certificate_templates_single_source check (
    (event_id is not null and hackathon_id is null)
    or (event_id is null and hackathon_id is not null)
  )
);

create unique index if not exists certificate_templates_event_id_key
  on public.certificate_templates(event_id) where event_id is not null;
create unique index if not exists certificate_templates_hackathon_id_key
  on public.certificate_templates(hackathon_id) where hackathon_id is not null;

create table if not exists public.participant_certificates (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events(id) on delete cascade,
  registration_id uuid references public.registrations(id) on delete cascade,
  hackathon_id uuid references public.hackathons(id) on delete cascade,
  team_member_id uuid references public.hackathon_team_members(id) on delete cascade,
  recipient_email text not null,
  recipient_name text not null,
  storage_path text not null unique,
  email_status text not null default 'queued' check (email_status in ('queued', 'sent', 'failed')),
  email_sent_at timestamptz,
  created_at timestamptz not null default timezone('utc'::text, now()),
  constraint participant_certificates_single_recipient check (
    (event_id is not null and registration_id is not null and hackathon_id is null and team_member_id is null)
    or (event_id is null and registration_id is null and hackathon_id is not null and team_member_id is not null)
  )
);

create unique index if not exists participant_certificates_registration_id_key
  on public.participant_certificates(registration_id) where registration_id is not null;
create unique index if not exists participant_certificates_team_member_id_key
  on public.participant_certificates(team_member_id) where team_member_id is not null;
create index if not exists participant_certificates_recipient_email_idx
  on public.participant_certificates(lower(recipient_email));

alter table public.certificate_templates enable row level security;
alter table public.participant_certificates enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'participant-certificates',
  'participant-certificates',
  false,
  10485760,
  array['image/png', 'image/jpeg', 'image/svg+xml']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
