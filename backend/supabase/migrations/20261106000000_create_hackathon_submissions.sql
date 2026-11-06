-- Hackathon submissions and AI ATS evaluation reports

create table if not exists public.hackathon_submissions (
    id uuid default gen_random_uuid() primary key,
    hackathon_id uuid not null references public.hackathons(id) on delete cascade,
    team_id uuid not null references public.hackathon_teams(id) on delete cascade,
    project_title text not null,
    project_description text,
    github_url text,
    demo_url text,
    video_url text,
    document_url text, -- Stored in Microsoft Azure Blob Storage
    document_filename text,
    tech_stack text[] default '{}',
    problem_statement_id uuid references public.hackathon_problem_statements(id) on delete set null,
    submitted_by uuid references auth.users(id) on delete set null,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null,
    updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
    unique (hackathon_id, team_id)
);

create index if not exists hackathon_submissions_hackathon_idx on public.hackathon_submissions (hackathon_id);
create index if not exists hackathon_submissions_team_idx on public.hackathon_submissions (team_id);

create table if not exists public.hackathon_evaluations (
    id uuid default gen_random_uuid() primary key,
    hackathon_id uuid not null references public.hackathons(id) on delete cascade,
    job_id text, -- Job ID from https://hackeval-2030.azurewebsites.net
    status text not null check (status in ('pending', 'processing', 'completed', 'failed')) default 'pending',
    total_submissions integer default 0,
    report_url text, -- Excel report stored in Microsoft Azure Blob Storage
    report_filename text,
    results jsonb default '[]'::jsonb,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null,
    updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists hackathon_evaluations_hackathon_idx on public.hackathon_evaluations (hackathon_id);

alter table public.hackathon_submissions enable row level security;
alter table public.hackathon_evaluations enable row level security;

-- RLS policies
create policy "Anyone can read submissions of published hackathons"
    on public.hackathon_submissions for select
    using (
        exists (
            select 1 from public.hackathons h
            where h.id = hackathon_id
              and h.status in ('published', 'closed', 'completed')
        )
    );

create policy "Team members can insert their submission"
    on public.hackathon_submissions for insert
    with check (
        public.is_hackathon_team_member(team_id)
        or public.is_admin_or_organizer()
    );

create policy "Team members can update their submission"
    on public.hackathon_submissions for update
    using (
        public.is_hackathon_team_member(team_id)
        or public.is_admin_or_organizer()
    );

create policy "Anyone can read evaluations of completed hackathons"
    on public.hackathon_evaluations for select
    using (
        public.is_admin_or_organizer()
        or exists (
            select 1 from public.hackathons h
            where h.id = hackathon_id
              and h.status = 'completed'
        )
    );

create policy "Admins and organizers manage evaluations"
    on public.hackathon_evaluations for all
    using (public.is_admin_or_organizer());

