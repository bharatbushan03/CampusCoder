-- Demo content for the local/cloud database the app actually reads.
-- Idempotent: fixed ids, conflict updates, and seed emails that do not match campus accounts.
-- Upcoming events are published and dated after 2026-12-03.
-- Leaderboard rankings are intentionally not seeded.

CREATE OR REPLACE FUNCTION public._seed_demo_student(
    p_id uuid,
    p_email text,
    p_full_name text,
    p_college text,
    p_branch text,
    p_year text
) RETURNS void
LANGUAGE plpgsql
AS $fn$
DECLARE
    meta jsonb := jsonb_build_object(
        'full_name', p_full_name,
        'college', p_college,
        'branch', p_branch,
        'year', p_year
    );
    rec record;
    expr text;
    cols text[] := ARRAY[]::text[];
    vals text[] := ARRAY[]::text[];
BEGIN
    IF EXISTS (SELECT 1 FROM auth.users WHERE id = p_id) THEN
        NULL;
    ELSIF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = lower(p_email)) THEN
        RAISE EXCEPTION 'Seed email % already belongs to a different account', p_email;
    ELSE
        FOR rec IN
            SELECT column_name, data_type, is_nullable, column_default, is_generated
            FROM information_schema.columns
            WHERE table_schema = 'auth' AND table_name = 'users'
            ORDER BY ordinal_position
        LOOP
            IF rec.is_generated = 'ALWAYS' THEN
                CONTINUE;
            END IF;

            expr := NULL;
            CASE rec.column_name
                WHEN 'id' THEN
                    expr := quote_literal(p_id::text) || '::uuid';
                WHEN 'email' THEN
                    expr := quote_literal(p_email);
                WHEN 'encrypted_password' THEN
                    IF rec.is_nullable = 'YES' THEN
                        expr := 'NULL';
                    ELSE
                        expr := quote_literal('seed-account-login-disabled');
                    END IF;
                WHEN 'email_confirmed_at' THEN
                    expr := 'timezone(''utc''::text, now())';
                WHEN 'raw_app_meta_data' THEN
                    expr := quote_literal('{"provider":"email","providers":["email"]}') || '::jsonb';
                WHEN 'raw_user_meta_data' THEN
                    expr := quote_literal(meta::text) || '::jsonb';
                WHEN 'role' THEN
                    expr := quote_literal('authenticated');
                WHEN 'aud' THEN
                    expr := quote_literal('authenticated');
                WHEN 'instance_id' THEN
                    expr := quote_literal('00000000-0000-0000-0000-000000000000') || '::uuid';
                WHEN 'created_at' THEN
                    expr := 'timezone(''utc''::text, now())';
                WHEN 'updated_at' THEN
                    expr := 'timezone(''utc''::text, now())';
                WHEN 'confirmation_token' THEN
                    expr := quote_literal('');
                WHEN 'recovery_token' THEN
                    expr := quote_literal('');
                WHEN 'email_change_token_new' THEN
                    expr := quote_literal('');
                WHEN 'email_change' THEN
                    expr := quote_literal('');
                WHEN 'email_change_token_current' THEN
                    expr := quote_literal('');
                WHEN 'phone_change' THEN
                    expr := quote_literal('');
                WHEN 'phone_change_token' THEN
                    expr := quote_literal('');
                WHEN 'reauthentication_token' THEN
                    expr := quote_literal('');
                WHEN 'is_super_admin' THEN
                    expr := 'false';
                WHEN 'is_sso_user' THEN
                    expr := 'false';
                WHEN 'is_anonymous' THEN
                    expr := 'false';
                WHEN 'email_change_confirm_status' THEN
                    expr := '0';
                ELSE
                    expr := NULL;
            END CASE;

            IF expr IS NULL THEN
                IF rec.is_nullable = 'YES' OR rec.column_default IS NOT NULL THEN
                    CONTINUE;
                END IF;
                IF rec.data_type IN ('text', 'character varying') THEN
                    expr := quote_literal('');
                ELSIF rec.data_type = 'boolean' THEN
                    expr := 'false';
                ELSIF rec.data_type IN ('integer', 'smallint', 'bigint') THEN
                    expr := '0';
                ELSIF rec.data_type = 'uuid' THEN
                    expr := 'gen_random_uuid()';
                ELSIF rec.data_type IN ('json', 'jsonb') THEN
                    expr := '''{}''::jsonb';
                ELSIF rec.data_type LIKE 'timestamp%' THEN
                    expr := 'timezone(''utc''::text, now())';
                ELSE
                    RAISE EXCEPTION 'Cannot seed auth.users column % (%)', rec.column_name, rec.data_type;
                END IF;
            END IF;

            cols := cols || quote_ident(rec.column_name);
            vals := vals || expr;
        END LOOP;

        EXECUTE 'INSERT INTO auth.users (' || array_to_string(cols, ', ') || ') VALUES (' || array_to_string(vals, ', ') || ')';
    END IF;

    INSERT INTO public.profiles (id, full_name, email, role, college, branch, year, club_id)
    VALUES (p_id, p_full_name, p_email, 'student', p_college, p_branch, p_year, NULL)
    ON CONFLICT (id) DO UPDATE SET
        full_name = EXCLUDED.full_name,
        email = EXCLUDED.email,
        college = EXCLUDED.college,
        branch = EXCLUDED.branch,
        year = EXCLUDED.year,
        club_id = NULL;
END;
$fn$;

SELECT public._seed_demo_student(
    'a1000001-0000-4000-8000-000000000001',
    'ananya.sharma@seed.campuscoder.local',
    'Ananya Sharma',
    'MIET',
    'CSE',
    '2028'
);
SELECT public._seed_demo_student(
    'a1000001-0000-4000-8000-000000000002',
    'rohan.verma@seed.campuscoder.local',
    'Rohan Verma',
    'MIET',
    'AIML',
    '2029'
);
SELECT public._seed_demo_student(
    'a1000001-0000-4000-8000-000000000003',
    'mehak.kaur@seed.campuscoder.local',
    'Mehak Kaur',
    'MIET',
    'CSE',
    '2028'
);
SELECT public._seed_demo_student(
    'a1000001-0000-4000-8000-000000000004',
    'arjun.nair@seed.campuscoder.local',
    'Arjun Nair',
    'MIET',
    'CSE',
    '2029'
);
SELECT public._seed_demo_student(
    'a1000001-0000-4000-8000-000000000005',
    'sana.qureshi@seed.campuscoder.local',
    'Sana Qureshi',
    'MIET',
    'CSE',
    '2027'
);
SELECT public._seed_demo_student(
    'a1000001-0000-4000-8000-000000000006',
    'kabir.mehta@seed.campuscoder.local',
    'Kabir Mehta',
    'MIET',
    'AIML',
    '2030'
);

DROP FUNCTION public._seed_demo_student(uuid, text, text, text, text, text);

INSERT INTO public.events (
    id,
    title,
    slug,
    short_description,
    full_description,
    event_type,
    mode,
    date,
    start_time,
    end_time,
    meeting_link,
    registration_deadline,
    status,
    club_id,
    college,
    capacity
) VALUES
    (
        'a2000001-0000-4000-8000-000000000001',
        'ACM Winter DSA Sprint',
        'acm-winter-dsa-sprint-2026',
        'A Saturday practice block on arrays, hashing, and two pointers, with a short discussion after each problem.',
        'ACM at MIET is running a three-hour practice session in the CSE lab. Bring a laptop. We will work through a small set of array, hashing, and two-pointer problems, then compare approaches. This is a practice sprint, not a ranked contest.',
        'coding_session',
        'offline',
        '2026-12-12',
        '10:00',
        '13:00',
        NULL,
        '2026-12-11 12:00:00+00',
        'published',
        '00000000-0000-0000-0000-000000000001',
        'MIET',
        40
    ),
    (
        'a2000001-0000-4000-8000-000000000002',
        'IEEE Sensor Node Workshop',
        'ieee-sensor-node-workshop-2026',
        'Read a datasheet, wire one sensor, and print a reading. Seats are limited to the kits on hand.',
        'The IEEE student branch will walk through a small sensor node: how to read a datasheet, connect one sensor, and print a stable reading. A few kits will be in the lab; others can follow on the shared screen. No prior hardware project is required.',
        'workshop',
        'hybrid',
        '2026-12-18',
        '15:00',
        '17:30',
        NULL,
        '2026-12-17 12:00:00+00',
        'published',
        '00000000-0000-0000-0000-000000000002',
        'MIET',
        30
    ),
    (
        'a2000001-0000-4000-8000-000000000003',
        'LeetCode Weekly Problem Discussion',
        'leetcode-weekly-discussion-2027-01',
        'Peers walk through two recent practice problems and the mistakes that showed up in the first attempt.',
        'LeetCode at MIET meets to discuss two problems from recent practice, including a wrong first approach and a cleaner rewrite. Come with your own attempt, even if it did not pass. The session stays in one classroom.',
        'coding_session',
        'offline',
        '2027-01-08',
        '16:30',
        '18:00',
        NULL,
        '2027-01-07 12:00:00+00',
        'published',
        '00000000-0000-0000-0000-000000000003',
        'MIET',
        36
    ),
    (
        'a2000001-0000-4000-8000-000000000004',
        'Python Graphs Workshop',
        'python-graphs-workshop-2027',
        'BFS, DFS, and one shortest-path example in Python, using the same style as the September problem-solving session.',
        'A follow-up to the earlier Python problem-solving session. We will represent a graph, trace BFS and DFS on a whiteboard, and implement one shortest-path example together. The pace is aimed at students who have written basic Python, not at contest finalists.',
        'workshop',
        'offline',
        '2027-01-17',
        '10:00',
        '13:30',
        NULL,
        '2027-01-16 12:00:00+00',
        'published',
        '00000000-0000-0000-0000-000000000001',
        'MIET',
        45
    ),
    (
        'a2000001-0000-4000-8000-000000000005',
        'MIET Mini Hack Night',
        'miet-mini-hack-night-2027',
        'A one-day campus build night. Teams of two to four ship a small tool other students can actually open.',
        'ACM is hosting a one-day hack night on campus. Teams of two to four pick a small campus problem, such as a lab notice board, a bus timing page, or a notes index, and demo it in the evening. There is no prize pool and no external sponsor track. Mentors from the chapter will be around the lab.',
        'challenge',
        'hybrid',
        '2027-01-31',
        '09:00',
        '21:00',
        NULL,
        '2027-01-30 12:00:00+00',
        'published',
        '00000000-0000-0000-0000-000000000001',
        'MIET',
        50
    ),
    (
        'a2000001-0000-4000-8000-000000000006',
        'Interview Prep Circle',
        'interview-prep-circle-2027-02',
        'A short online circle for resume feedback and one mock question, run by senior students.',
        'IEEE and graduating students host a two-hour online circle. Each participant gets a short resume note and one technical or project question. The group is capped so everyone gets a turn. This is peer review, not a placement guarantee.',
        'webinar',
        'online',
        '2027-02-07',
        '11:00',
        '13:00',
        NULL,
        '2027-02-06 12:00:00+00',
        'published',
        '00000000-0000-0000-0000-000000000002',
        'MIET',
        24
    )
ON CONFLICT (slug) DO UPDATE SET
    title = EXCLUDED.title,
    short_description = EXCLUDED.short_description,
    full_description = EXCLUDED.full_description,
    event_type = EXCLUDED.event_type,
    mode = EXCLUDED.mode,
    date = EXCLUDED.date,
    start_time = EXCLUDED.start_time,
    end_time = EXCLUDED.end_time,
    meeting_link = EXCLUDED.meeting_link,
    registration_deadline = EXCLUDED.registration_deadline,
    status = EXCLUDED.status,
    club_id = EXCLUDED.club_id,
    college = EXCLUDED.college,
    capacity = EXCLUDED.capacity,
    updated_at = timezone('utc'::text, now());

INSERT INTO public.showcase_projects (
    id,
    title,
    tagline,
    description,
    tech_stack,
    category,
    github_url,
    live_url,
    author_id,
    author_name,
    author_email,
    author_college,
    author_branch,
    author_year,
    stars,
    featured,
    status,
    created_at
) VALUES
    (
        'a3000001-0000-4000-8000-000000000001',
        'Campus Bus ETA Board',
        'A small board that shows the next campus bus from the student stops.',
        'Ananya built a one-page board for the stops students actually use. It lists the next departure, a late flag, and a note when the afternoon loop is cancelled. The data is a JSON file the bus committee can edit.',
        ARRAY['Next.js', 'TypeScript', 'Leaflet'],
        'Web App',
        NULL,
        NULL,
        'a1000001-0000-4000-8000-000000000001',
        'Ananya Sharma',
        'ananya.sharma@seed.campuscoder.local',
        'MIET',
        'CSE',
        '2028',
        6,
        true,
        'approved',
        '2026-11-20 09:00:00+00'
    ),
    (
        'a3000001-0000-4000-8000-000000000002',
        'Lab Vacancy Board',
        'See which CSE labs are free for the next hour.',
        'Rohan tracks the published lab timetable and marks a room free, in class, or reserved for a club session. It is meant for students looking for a quiet machine, not for attendance.',
        ARRAY['React', 'Express', 'PostgreSQL'],
        'Web App',
        NULL,
        NULL,
        'a1000001-0000-4000-8000-000000000002',
        'Rohan Verma',
        'rohan.verma@seed.campuscoder.local',
        'MIET',
        'AIML',
        '2029',
        3,
        false,
        'approved',
        '2026-11-18 09:00:00+00'
    ),
    (
        'a3000001-0000-4000-8000-000000000003',
        'Syllabus Notes Search',
        'Search semester notes by subject code instead of scrolling a shared folder.',
        'Mehak indexed the note titles already used in the resources library and added search by subject code, semester, and a couple of topic words. Results link back to the file the faculty uploaded.',
        ARRAY['Python', 'SQLite'],
        'Tool',
        NULL,
        NULL,
        'a1000001-0000-4000-8000-000000000003',
        'Mehak Kaur',
        'mehak.kaur@seed.campuscoder.local',
        'MIET',
        'CSE',
        '2028',
        4,
        true,
        'approved',
        '2026-11-22 09:00:00+00'
    ),
    (
        'a3000001-0000-4000-8000-000000000004',
        'Contest Reminder CLI',
        'A terminal reminder for the club practice slot and one weekend contest.',
        'Sana wrote a small CLI that prints the next ACM or LeetCode practice from a local calendar file. It does not submit code or track ratings.',
        ARRAY['Node.js'],
        'CLI',
        NULL,
        NULL,
        'a1000001-0000-4000-8000-000000000005',
        'Sana Qureshi',
        'sana.qureshi@seed.campuscoder.local',
        'MIET',
        'CSE',
        '2027',
        2,
        false,
        'approved',
        '2026-11-12 09:00:00+00'
    )
ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    tagline = EXCLUDED.tagline,
    description = EXCLUDED.description,
    tech_stack = EXCLUDED.tech_stack,
    category = EXCLUDED.category,
    github_url = EXCLUDED.github_url,
    live_url = EXCLUDED.live_url,
    author_id = EXCLUDED.author_id,
    author_name = EXCLUDED.author_name,
    author_email = EXCLUDED.author_email,
    author_college = EXCLUDED.author_college,
    author_branch = EXCLUDED.author_branch,
    author_year = EXCLUDED.author_year,
    stars = EXCLUDED.stars,
    featured = EXCLUDED.featured,
    status = EXCLUDED.status;

INSERT INTO public.resources (
    id,
    title,
    description,
    link,
    category,
    college,
    is_active,
    created_at
) VALUES
    (
        'a4000001-0000-4000-8000-000000000001',
        'CS50x: Introduction to Computer Science',
        'Harvard''s introductory CS course. Useful if you want a structured path before the club workshops.',
        'https://cs50.harvard.edu/x/',
        'courses',
        'MIET',
        true,
        '2026-12-03 04:00:00+00'
    ),
    (
        'a4000001-0000-4000-8000-000000000002',
        'MIT Missing Semester',
        'Short lessons on the shell, git, and debugging that do not show up in most semester syllabi.',
        'https://missing.csail.mit.edu/',
        'courses',
        'MIET',
        true,
        '2026-12-03 04:05:00+00'
    ),
    (
        'a4000001-0000-4000-8000-000000000003',
        'Tech Interview Handbook',
        'A public guide for resumes, project write-ups, and the kinds of questions asked in campus interviews.',
        'https://www.techinterviewhandbook.org/',
        'interview-prep',
        'MIET',
        true,
        '2026-12-03 04:10:00+00'
    ),
    (
        'a4000001-0000-4000-8000-000000000004',
        'First Contributions',
        'A walkthrough for opening a first pull request, used by the club when someone wants to try open source.',
        'https://firstcontributions.github.io/',
        'open-source',
        'MIET',
        true,
        '2026-12-03 04:15:00+00'
    ),
    (
        'a4000001-0000-4000-8000-000000000005',
        'LeetCode Study Plan',
        'Topic-wise practice lists. Pair this with the Saturday sprint instead of grinding a random problem.',
        'https://leetcode.com/studyplan/',
        'practice',
        'MIET',
        true,
        '2026-12-03 04:20:00+00'
    ),
    (
        'a4000001-0000-4000-8000-000000000006',
        'freeCodeCamp Responsive Web Design',
        'A free certification track for HTML and CSS, kept here for first-year students starting the web track.',
        'https://www.freecodecamp.org/learn/2022/responsive-web-design/',
        'certifications',
        'MIET',
        true,
        '2026-12-03 04:25:00+00'
    )
ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    description = EXCLUDED.description,
    link = EXCLUDED.link,
    category = EXCLUDED.category,
    college = EXCLUDED.college,
    is_active = EXCLUDED.is_active;
