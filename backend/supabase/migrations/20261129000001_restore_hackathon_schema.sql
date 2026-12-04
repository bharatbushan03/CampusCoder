create table if not exists public.hackathons (
    id uuid default gen_random_uuid() primary key,
    title text not null,
    slug text unique not null,
    short_description text,
    full_description text,
    college text not null default 'MIET',
    club_id uuid,
    mode text not null check (mode in ('online', 'offline', 'hybrid')) default 'offline',
    min_team_size integer not null default 1 check (min_team_size >= 1 and min_team_size <= 10),
    max_team_size integer not null default 4 check (max_team_size >= 1 and max_team_size <= 10),
    registration_opens_at timestamp with time zone,
    registration_deadline timestamp with time zone,
    starts_at timestamp with time zone not null,
    ends_at timestamp with time zone not null,
    ps_release_at timestamp with time zone,
    banner_url text,
    venue text,
    prize_pool text,
    rules text,
    status text not null check (status in ('draft', 'published', 'closed', 'completed', 'cancelled')) default 'draft',
    created_by uuid references auth.users on delete set null,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null,
    updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
    constraint hackathons_team_size_range check (min_team_size <= max_team_size),
    constraint hackathons_time_range check (ends_at > starts_at)
);

create table if not exists public.hackathon_problem_statements (
    id uuid default gen_random_uuid() primary key,
    hackathon_id uuid not null references public.hackathons(id) on delete cascade,
    title text not null,
    description text,
    file_url text,
    track text,
    created_by uuid references auth.users on delete set null,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null,
    updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists public.hackathon_teams (
    id uuid default gen_random_uuid() primary key,
    hackathon_id uuid not null references public.hackathons(id) on delete cascade,
    name text not null,
    team_size integer not null check (team_size >= 1 and team_size <= 10),
    leader_id uuid not null references public.profiles(id) on delete cascade,
    status text not null check (status in ('registered', 'withdrawn')) default 'registered',
    created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists public.hackathon_team_members (
    id uuid default gen_random_uuid() primary key,
    team_id uuid not null references public.hackathon_teams(id) on delete cascade,
    hackathon_id uuid not null references public.hackathons(id) on delete cascade,
    user_id uuid not null references public.profiles(id) on delete cascade,
    email text not null,
    full_name text not null,
    college text not null,
    role text not null check (role in ('leader', 'member')) default 'member',
    joined_at timestamp with time zone default timezone('utc'::text, now()) not null,
    unique (hackathon_id, user_id),
    unique (hackathon_id, email)
);

create table if not exists public.hackathon_submissions (
    id uuid default gen_random_uuid() primary key,
    hackathon_id uuid not null references public.hackathons(id) on delete cascade,
    team_id uuid not null references public.hackathon_teams(id) on delete cascade,
    project_title text not null,
    project_description text,
    github_url text,
    demo_url text,
    video_url text,
    document_url text,
    document_filename text,
    tech_stack text[] default '{}',
    problem_statement_id uuid references public.hackathon_problem_statements(id) on delete set null,
    submitted_by uuid references auth.users(id) on delete set null,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null,
    updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
    unique (hackathon_id, team_id)
);

create table if not exists public.hackathon_evaluations (
    id uuid default gen_random_uuid() primary key,
    hackathon_id uuid not null references public.hackathons(id) on delete cascade,
    job_id text,
    status text not null check (status in ('pending', 'processing', 'completed', 'failed')) default 'pending',
    total_submissions integer default 0,
    report_url text,
    report_filename text,
    results jsonb default '[]'::jsonb,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null,
    updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists hackathons_status_idx on public.hackathons (status);
create index if not exists hackathons_college_idx on public.hackathons (college);
create index if not exists hackathons_starts_at_idx on public.hackathons (starts_at desc);
create index if not exists hackathon_ps_hackathon_idx on public.hackathon_problem_statements (hackathon_id);
create index if not exists hackathon_teams_hackathon_idx on public.hackathon_teams (hackathon_id);
create index if not exists hackathon_teams_leader_idx on public.hackathon_teams (leader_id);
create index if not exists hackathon_members_team_idx on public.hackathon_team_members (team_id);
create index if not exists hackathon_members_user_idx on public.hackathon_team_members (user_id);
create index if not exists hackathon_submissions_hackathon_idx on public.hackathon_submissions (hackathon_id);
create index if not exists hackathon_submissions_team_idx on public.hackathon_submissions (team_id);
create index if not exists hackathon_evaluations_hackathon_idx on public.hackathon_evaluations (hackathon_id);

alter table public.hackathons enable row level security;
alter table public.hackathon_problem_statements enable row level security;
alter table public.hackathon_teams enable row level security;
alter table public.hackathon_team_members enable row level security;
alter table public.hackathon_submissions enable row level security;
alter table public.hackathon_evaluations enable row level security;

drop trigger if exists update_hackathons_updated_at on public.hackathons;
create trigger update_hackathons_updated_at
    before update on public.hackathons
    for each row execute procedure public.update_updated_at_column();

drop trigger if exists update_hackathon_ps_updated_at on public.hackathon_problem_statements;
create trigger update_hackathon_ps_updated_at
    before update on public.hackathon_problem_statements
    for each row execute procedure public.update_updated_at_column();

create or replace function public.is_hackathon_team_member(p_team_id uuid)
returns boolean as $$
begin
    return exists (
        select 1 from public.hackathon_team_members
        where team_id = p_team_id
          and user_id = auth.uid()
    );
end;
$$ language plpgsql security definer stable set search_path = public;

drop policy if exists "Anyone can read published hackathons" on public.hackathons;
create policy "Anyone can read published hackathons"
    on public.hackathons for select
    using (status in ('published', 'closed', 'completed'));

drop policy if exists "Admins and organizers manage hackathons" on public.hackathons;
create policy "Admins and organizers manage hackathons"
    on public.hackathons for all
    using (public.is_admin_or_organizer());

drop policy if exists "Anyone can read released problem statements" on public.hackathon_problem_statements;
create policy "Anyone can read released problem statements"
    on public.hackathon_problem_statements for select
    using (
        exists (
            select 1 from public.hackathons h
            where h.id = hackathon_id
              and h.status in ('published', 'closed', 'completed')
              and h.ps_release_at is not null
              and h.ps_release_at <= timezone('utc'::text, now())
        )
    );

drop policy if exists "Admins and organizers manage problem statements" on public.hackathon_problem_statements;
create policy "Admins and organizers manage problem statements"
    on public.hackathon_problem_statements for all
    using (public.is_admin_or_organizer());

drop policy if exists "Anyone can read teams for visible hackathons" on public.hackathon_teams;
create policy "Anyone can read teams for visible hackathons"
    on public.hackathon_teams for select
    using (
        exists (
            select 1 from public.hackathons h
            where h.id = hackathon_id
              and h.status in ('published', 'closed', 'completed')
        )
    );

drop policy if exists "Admins and organizers manage hackathon teams" on public.hackathon_teams;
create policy "Admins and organizers manage hackathon teams"
    on public.hackathon_teams for all
    using (public.is_admin_or_organizer());

drop policy if exists "Team members and staff can read roster" on public.hackathon_team_members;
create policy "Team members and staff can read roster"
    on public.hackathon_team_members for select
    using (
        public.is_admin_or_organizer()
        or user_id = auth.uid()
        or public.is_hackathon_team_member(team_id)
    );

drop policy if exists "Admins and organizers manage team members" on public.hackathon_team_members;
create policy "Admins and organizers manage team members"
    on public.hackathon_team_members for all
    using (public.is_admin_or_organizer());

drop policy if exists "Anyone can read submissions of published hackathons" on public.hackathon_submissions;
create policy "Anyone can read submissions of published hackathons"
    on public.hackathon_submissions for select
    using (
        exists (
            select 1 from public.hackathons h
            where h.id = hackathon_id
              and h.status in ('published', 'closed', 'completed')
        )
    );

drop policy if exists "Team members can insert their submission" on public.hackathon_submissions;
create policy "Team members can insert their submission"
    on public.hackathon_submissions for insert
    with check (
        public.is_hackathon_team_member(team_id)
        or public.is_admin_or_organizer()
    );

drop policy if exists "Team members can update their submission" on public.hackathon_submissions;
create policy "Team members can update their submission"
    on public.hackathon_submissions for update
    using (
        public.is_hackathon_team_member(team_id)
        or public.is_admin_or_organizer()
    );

drop policy if exists "Anyone can read evaluations of completed hackathons" on public.hackathon_evaluations;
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

drop policy if exists "Admins and organizers manage evaluations" on public.hackathon_evaluations;
create policy "Admins and organizers manage evaluations"
    on public.hackathon_evaluations for all
    using (public.is_admin_or_organizer());
