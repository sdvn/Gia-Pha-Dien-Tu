-- ============================================================
-- 🌳 Gia Pha Dien Tu — Database Setup v2 (Full app schema)
-- ============================================================
-- Run in Supabase SQL Editor.
-- This script is idempotent where possible and extends v1 schema
-- so current frontend routes can run against one consistent DB.
-- ============================================================

-- Extensions
create extension if not exists pgcrypto;

-- ============================================================
-- 1) CORE TABLES: people + families
-- ============================================================

create table if not exists public.people (
    handle text primary key,
    gramps_id text,
    gender int not null default 1,
    display_name text not null,
    surname text,
    first_name text,
    generation int default 1,
    chi int,
    birth_year int,
    birth_date text,
    birth_place text,
    death_year int,
    death_date text,
    death_place text,
    is_living boolean default true,
    is_privacy_filtered boolean default false,
    is_patrilineal boolean default true,
    families text[] default '{}',
    parent_families text[] default '{}',
    phone text,
    email text,
    zalo text,
    facebook text,
    current_address text,
    hometown text,
    occupation text,
    company text,
    education text,
    nick_name text,
    notes text,
    biography text,
    tags text[] default '{}',
    created_at timestamptz default now(),
    updated_at timestamptz default now()
);

create table if not exists public.families (
    handle text primary key,
    father_handle text,
    mother_handle text,
    children text[] default '{}',
    created_at timestamptz default now(),
    updated_at timestamptz default now()
);

create index if not exists idx_people_generation on public.people (generation);
create index if not exists idx_people_surname on public.people (surname);
create index if not exists idx_families_father on public.families (father_handle);
create index if not exists idx_families_mother on public.families (mother_handle);

-- updated_at trigger helper
create or replace function public.update_updated_at()
returns trigger as $$
begin
    new.updated_at = now();
    return new;
end;
$$ language plpgsql;

drop trigger if exists people_updated_at on public.people;
create trigger people_updated_at
before update on public.people
for each row execute function public.update_updated_at();

drop trigger if exists families_updated_at on public.families;
create trigger families_updated_at
before update on public.families
for each row execute function public.update_updated_at();

-- ============================================================
-- 2) AUTH PROFILE + INVITES
-- ============================================================

create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    email text unique not null,
    display_name text,
    role text not null default 'member',
    status text not null default 'active',
    person_handle text,
    avatar_url text,
    created_at timestamptz default now(),
    updated_at timestamptz default now()
);

alter table public.profiles
    add column if not exists status text;

alter table public.profiles
    alter column role set default 'member';

alter table public.profiles
    alter column status set default 'active';

update public.profiles
set role = case
    when role = 'viewer' then 'member'
    when role is null or role = '' then 'member'
    else role
end;

update public.profiles
set status = coalesce(nullif(status, ''), 'active');

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
check (role in ('admin', 'member', 'editor', 'archivist', 'guest', 'viewer'));

alter table public.profiles drop constraint if exists profiles_status_check;
alter table public.profiles add constraint profiles_status_check
check (status in ('active', 'suspended', 'invited', 'disabled'));

create index if not exists idx_profiles_role on public.profiles (role);
create index if not exists idx_profiles_status on public.profiles (status);

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at
before update on public.profiles
for each row execute function public.update_updated_at();

create table if not exists public.invite_links (
    id uuid primary key default gen_random_uuid(),
    code text not null unique,
    role text not null default 'member',
    max_uses int not null default 1,
    used_count int not null default 0,
    expires_at timestamptz,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz default now()
);

alter table public.invite_links drop constraint if exists invite_links_role_check;
alter table public.invite_links add constraint invite_links_role_check
check (role in ('admin', 'member', 'editor', 'archivist', 'guest', 'viewer'));

alter table public.invite_links drop constraint if exists invite_links_usage_check;
alter table public.invite_links add constraint invite_links_usage_check
check (max_uses >= 1 and used_count >= 0 and used_count <= max_uses);

create index if not exists idx_invite_links_code on public.invite_links (code);
create index if not exists idx_invite_links_created_at on public.invite_links (created_at desc);

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger as $$
declare
    user_email text;
    user_display_name text;
begin
    user_email := coalesce(new.email, new.raw_user_meta_data->>'email', '');
    user_display_name := coalesce(new.raw_user_meta_data->>'display_name', split_part(user_email, '@', 1));

    if user_email <> '' then
        insert into public.profiles (id, email, display_name, role, status)
        values (
            new.id,
            user_email,
            user_display_name,
            case when user_email = 'your-admin@example.com' then 'admin' else 'member' end,
            'active'
        )
        on conflict (id) do update
        set email = excluded.email,
            display_name = coalesce(public.profiles.display_name, excluded.display_name);
    end if;

    return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ============================================================
-- 3) CONTRIBUTIONS + COMMENTS
-- ============================================================

create table if not exists public.contributions (
    id uuid primary key default gen_random_uuid(),
    author_id uuid references auth.users(id) on delete set null,
    author_email text,
    person_handle text not null,
    person_name text,
    field_name text not null,
    field_label text,
    old_value text,
    new_value text not null,
    note text,
    status text not null default 'pending',
    admin_note text,
    reviewed_by uuid references auth.users(id) on delete set null,
    reviewed_at timestamptz,
    created_at timestamptz default now()
);

alter table public.contributions drop constraint if exists contributions_status_check;
alter table public.contributions add constraint contributions_status_check
check (status in ('pending', 'approved', 'rejected'));

alter table public.contributions drop constraint if exists contributions_value_length;
alter table public.contributions add constraint contributions_value_length
check (char_length(new_value) <= 5000);

create index if not exists idx_contributions_status on public.contributions(status);
create index if not exists idx_contributions_person on public.contributions(person_handle);
create index if not exists idx_contributions_created_at on public.contributions(created_at desc);

-- Unified comments table to support both:
-- - profile comments: person_handle + content
-- - feed comments: post_id + body
create table if not exists public.comments (
    id uuid primary key default gen_random_uuid(),
    author_id uuid references auth.users(id) on delete set null,
    author_email text,
    author_name text,
    person_handle text,
    post_id uuid,
    parent_id uuid references public.comments(id) on delete cascade,
    content text,
    body text,
    created_at timestamptz default now()
);

alter table public.comments
    add column if not exists post_id uuid,
    add column if not exists parent_id uuid,
    add column if not exists body text;

alter table public.comments drop constraint if exists comments_content_length;
alter table public.comments add constraint comments_content_length
check (
    (
        (content is not null and char_length(content) between 1 and 2000)
        or
        (body is not null and char_length(body) between 1 and 5000)
    )
    and
    (person_handle is not null or post_id is not null)
);

create index if not exists idx_comments_person on public.comments(person_handle);
create index if not exists idx_comments_post on public.comments(post_id);
create index if not exists idx_comments_created_at on public.comments(created_at asc);

-- ============================================================
-- 4) FEED
-- ============================================================

create table if not exists public.posts (
    id uuid primary key default gen_random_uuid(),
    author_id uuid references auth.users(id) on delete set null,
    type text not null default 'general',
    title text,
    body text not null,
    is_pinned boolean not null default false,
    status text not null default 'published',
    created_at timestamptz default now(),
    updated_at timestamptz default now()
);

alter table public.posts drop constraint if exists posts_status_check;
alter table public.posts add constraint posts_status_check
check (status in ('draft', 'published', 'archived', 'hidden'));

create index if not exists idx_posts_created_at on public.posts(created_at desc);
create index if not exists idx_posts_status on public.posts(status);
create index if not exists idx_posts_pinned on public.posts(is_pinned desc, created_at desc);

drop trigger if exists posts_updated_at on public.posts;
create trigger posts_updated_at
before update on public.posts
for each row execute function public.update_updated_at();

-- ============================================================
-- 5) EVENTS + RSVP
-- ============================================================

create table if not exists public.events (
    id uuid primary key default gen_random_uuid(),
    title text not null,
    description text,
    start_at timestamptz not null,
    end_at timestamptz,
    location text,
    type text not null default 'OTHER',
    is_recurring boolean not null default false,
    creator_id uuid references auth.users(id) on delete set null,
    created_at timestamptz default now(),
    updated_at timestamptz default now()
);

alter table public.events drop constraint if exists events_type_check;
alter table public.events add constraint events_type_check
check (type in ('MEMORIAL', 'MEETING', 'FESTIVAL', 'OTHER'));

create index if not exists idx_events_start_at on public.events(start_at desc);
create index if not exists idx_events_creator on public.events(creator_id);

drop trigger if exists events_updated_at on public.events;
create trigger events_updated_at
before update on public.events
for each row execute function public.update_updated_at();

create table if not exists public.event_rsvps (
    id uuid primary key default gen_random_uuid(),
    event_id uuid not null references public.events(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    status text not null,
    created_at timestamptz default now(),
    updated_at timestamptz default now(),
    unique (event_id, user_id)
);

alter table public.event_rsvps drop constraint if exists event_rsvps_status_check;
alter table public.event_rsvps add constraint event_rsvps_status_check
check (status in ('GOING', 'MAYBE', 'NOT_GOING'));

create index if not exists idx_event_rsvps_event on public.event_rsvps(event_id);
create index if not exists idx_event_rsvps_user on public.event_rsvps(user_id);

drop trigger if exists event_rsvps_updated_at on public.event_rsvps;
create trigger event_rsvps_updated_at
before update on public.event_rsvps
for each row execute function public.update_updated_at();

-- ============================================================
-- 6) MEDIA
-- ============================================================

create table if not exists public.media (
    id uuid primary key default gen_random_uuid(),
    file_name text not null,
    mime_type text,
    file_size bigint,
    title text,
    description text,
    state text not null default 'PENDING',
    uploader_id uuid references auth.users(id) on delete set null,
    created_at timestamptz default now(),
    updated_at timestamptz default now()
);

alter table public.media drop constraint if exists media_state_check;
alter table public.media add constraint media_state_check
check (state in ('PENDING', 'PUBLISHED', 'REJECTED'));

create index if not exists idx_media_state on public.media(state);
create index if not exists idx_media_created_at on public.media(created_at desc);

drop trigger if exists media_updated_at on public.media;
create trigger media_updated_at
before update on public.media
for each row execute function public.update_updated_at();

-- ============================================================
-- 7) NOTIFICATIONS
-- ============================================================

create table if not exists public.notifications (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    type text not null default 'SYSTEM',
    title text not null,
    message text not null,
    link_url text,
    is_read boolean not null default false,
    created_at timestamptz default now()
);

create index if not exists idx_notifications_user_created on public.notifications(user_id, created_at desc);
create index if not exists idx_notifications_user_read on public.notifications(user_id, is_read);

-- ============================================================
-- 8) AUDIT LOGS
-- ============================================================

create table if not exists public.audit_logs (
    id uuid primary key default gen_random_uuid(),
    actor_id uuid references auth.users(id) on delete set null,
    action text not null,
    entity_type text not null,
    entity_id text,
    payload jsonb,
    created_at timestamptz default now()
);

create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);
create index if not exists idx_audit_logs_entity on public.audit_logs(entity_type, entity_id);

-- ============================================================
-- 9) ENABLE RLS
-- ============================================================

alter table public.people enable row level security;
alter table public.families enable row level security;
alter table public.profiles enable row level security;
alter table public.invite_links enable row level security;
alter table public.contributions enable row level security;
alter table public.comments enable row level security;
alter table public.posts enable row level security;
alter table public.events enable row level security;
alter table public.event_rsvps enable row level security;
alter table public.media enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

-- ============================================================
-- 10) RLS POLICIES (drop/create to keep idempotent)
-- ============================================================

-- people
DROP POLICY IF EXISTS "anyone can read people" ON public.people;
DROP POLICY IF EXISTS "authenticated can update people" ON public.people;
DROP POLICY IF EXISTS "authenticated can insert people" ON public.people;
DROP POLICY IF EXISTS "admin can delete people" ON public.people;

create policy "anyone can read people" on public.people
for select using (true);

create policy "authenticated can update people" on public.people
for update using (auth.role() = 'authenticated');

create policy "authenticated can insert people" on public.people
for insert with check (auth.role() = 'authenticated');

create policy "admin can delete people" on public.people
for delete using (exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
));

-- families
DROP POLICY IF EXISTS "anyone can read families" ON public.families;
DROP POLICY IF EXISTS "authenticated can update families" ON public.families;
DROP POLICY IF EXISTS "authenticated can insert families" ON public.families;
DROP POLICY IF EXISTS "admin can delete families" ON public.families;

create policy "anyone can read families" on public.families
for select using (true);

create policy "authenticated can update families" on public.families
for update using (auth.role() = 'authenticated');

create policy "authenticated can insert families" on public.families
for insert with check (auth.role() = 'authenticated');

create policy "admin can delete families" on public.families
for delete using (exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
));

-- profiles
DROP POLICY IF EXISTS "anyone can read profiles" ON public.profiles;
DROP POLICY IF EXISTS "users can insert own profile" ON public.profiles;
DROP POLICY IF EXISTS "users or admin can update profile" ON public.profiles;

create policy "anyone can read profiles" on public.profiles
for select using (true);

create policy "users can insert own profile" on public.profiles
for insert with check (auth.uid() = id);

create policy "users or admin can update profile" on public.profiles
for update using (
    auth.uid() = id
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
);

-- invite_links
DROP POLICY IF EXISTS "admin can read invites" ON public.invite_links;
DROP POLICY IF EXISTS "admin can insert invites" ON public.invite_links;
DROP POLICY IF EXISTS "admin can update invites" ON public.invite_links;
DROP POLICY IF EXISTS "admin can delete invites" ON public.invite_links;

create policy "admin can read invites" on public.invite_links
for select using (exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
));

create policy "admin can insert invites" on public.invite_links
for insert with check (exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
));

create policy "admin can update invites" on public.invite_links
for update using (exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
));

create policy "admin can delete invites" on public.invite_links
for delete using (exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
));

-- contributions
DROP POLICY IF EXISTS "anyone can read contributions" ON public.contributions;
DROP POLICY IF EXISTS "users can insert contributions" ON public.contributions;
DROP POLICY IF EXISTS "admin can update contributions" ON public.contributions;

create policy "anyone can read contributions" on public.contributions
for select using (true);

create policy "users can insert contributions" on public.contributions
for insert with check (auth.uid() = author_id);

create policy "admin can update contributions" on public.contributions
for update using (exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
));

-- comments
DROP POLICY IF EXISTS "anyone can read comments" ON public.comments;
DROP POLICY IF EXISTS "users can insert comments" ON public.comments;
DROP POLICY IF EXISTS "owner or admin can delete comments" ON public.comments;

create policy "anyone can read comments" on public.comments
for select using (true);

create policy "users can insert comments" on public.comments
for insert with check (auth.uid() = author_id);

create policy "owner or admin can delete comments" on public.comments
for delete using (
    author_id = auth.uid()
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
);

-- posts
DROP POLICY IF EXISTS "anyone can read published posts" ON public.posts;
DROP POLICY IF EXISTS "authenticated can insert posts" ON public.posts;
DROP POLICY IF EXISTS "owner or admin can update posts" ON public.posts;
DROP POLICY IF EXISTS "owner or admin can delete posts" ON public.posts;

create policy "anyone can read published posts" on public.posts
for select using (status = 'published' or auth.role() = 'authenticated');

create policy "authenticated can insert posts" on public.posts
for insert with check (auth.uid() = author_id);

create policy "owner or admin can update posts" on public.posts
for update using (
    author_id = auth.uid()
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
);

create policy "owner or admin can delete posts" on public.posts
for delete using (
    author_id = auth.uid()
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
);

-- events
DROP POLICY IF EXISTS "anyone can read events" ON public.events;
DROP POLICY IF EXISTS "authenticated can create events" ON public.events;
DROP POLICY IF EXISTS "creator or admin can update events" ON public.events;
DROP POLICY IF EXISTS "creator or admin can delete events" ON public.events;

create policy "anyone can read events" on public.events
for select using (true);

create policy "authenticated can create events" on public.events
for insert with check (auth.uid() = creator_id);

create policy "creator or admin can update events" on public.events
for update using (
    creator_id = auth.uid()
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
);

create policy "creator or admin can delete events" on public.events
for delete using (
    creator_id = auth.uid()
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
);

-- event_rsvps
DROP POLICY IF EXISTS "anyone can read event rsvps" ON public.event_rsvps;
DROP POLICY IF EXISTS "users manage own rsvp" ON public.event_rsvps;

create policy "anyone can read event rsvps" on public.event_rsvps
for select using (true);

create policy "users manage own rsvp" on public.event_rsvps
for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- media
DROP POLICY IF EXISTS "anyone can read media" ON public.media;
DROP POLICY IF EXISTS "authenticated can upload media" ON public.media;
DROP POLICY IF EXISTS "admin can moderate media" ON public.media;

create policy "anyone can read media" on public.media
for select using (true);

create policy "authenticated can upload media" on public.media
for insert with check (auth.uid() = uploader_id);

create policy "admin can moderate media" on public.media
for update using (exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
));

-- notifications
DROP POLICY IF EXISTS "users can read own notifications" ON public.notifications;
DROP POLICY IF EXISTS "users can update own notifications" ON public.notifications;
DROP POLICY IF EXISTS "admin can insert notifications" ON public.notifications;

create policy "users can read own notifications" on public.notifications
for select using (auth.uid() = user_id);

create policy "users can update own notifications" on public.notifications
for update using (auth.uid() = user_id);

create policy "admin can insert notifications" on public.notifications
for insert with check (exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
));

-- audit_logs
DROP POLICY IF EXISTS "admin can read audit logs" ON public.audit_logs;
DROP POLICY IF EXISTS "authenticated can insert audit logs" ON public.audit_logs;

create policy "admin can read audit logs" on public.audit_logs
for select using (exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
));

create policy "authenticated can insert audit logs" on public.audit_logs
for insert with check (auth.role() = 'authenticated');

-- ============================================================
-- 11) DEMO DATA (optional)
-- ============================================================

insert into public.people (handle, display_name, gender, generation, birth_year, death_year, is_living, is_patrilineal, families, parent_families) values
('P001', 'Nguyen Van An',    1, 1, 1920, 1995, false, true,  '{"F001"}', '{}'),
('P002', 'Nguyen Van Binh',  1, 2, 1945, null, true,  true,  '{"F002"}', '{"F001"}'),
('P003', 'Nguyen Van Cuong', 1, 2, 1948, null, true,  true,  '{"F003"}', '{"F001"}'),
('P004', 'Nguyen Van Dung',  1, 2, 1951, 2020, false, true,  '{"F004"}', '{"F001"}'),
('P005', 'Nguyen Van Hai',   1, 3, 1970, null, true,  true,  '{"F005"}', '{"F002"}'),
('P006', 'Nguyen Van Hung',  1, 3, 1973, null, true,  true,  '{}',       '{"F002"}'),
('P007', 'Nguyen Van Khoa',  1, 3, 1975, null, true,  true,  '{"F006"}', '{"F003"}'),
('P008', 'Nguyen Van Khanh', 1, 3, 1978, null, true,  true,  '{}',       '{"F003"}'),
('P009', 'Nguyen Van Long',  1, 3, 1980, null, true,  true,  '{}',       '{"F004"}'),
('P010', 'Nguyen Van Minh',  1, 4, 1995, null, true,  true,  '{}',       '{"F005"}'),
('P011', 'Nguyen Van Nam',   1, 4, 1998, null, true,  true,  '{}',       '{"F005"}'),
('P012', 'Nguyen Van Phuc',  1, 4, 2000, null, true,  true,  '{}',       '{"F006"}'),
('P013', 'Tran Thi Lan',     2, 1, 1925, 2000, false, false, '{}',       '{}'),
('P014', 'Le Thi Mai',       2, 2, 1948, null, true,  false, '{}',       '{}'),
('P015', 'Pham Thi Hoa',     2, 3, 1972, null, true,  false, '{}',       '{}')
on conflict (handle) do nothing;

insert into public.families (handle, father_handle, mother_handle, children) values
('F001', 'P001', 'P013', '{"P002","P003","P004"}'),
('F002', 'P002', 'P014', '{"P005","P006"}'),
('F003', 'P003', null,   '{"P007","P008"}'),
('F004', 'P004', null,   '{"P009"}'),
('F005', 'P005', 'P015', '{"P010","P011"}'),
('F006', 'P007', null,   '{"P012"}')
on conflict (handle) do nothing;

select '✅ Database setup v2 complete (full schema).' as status;
