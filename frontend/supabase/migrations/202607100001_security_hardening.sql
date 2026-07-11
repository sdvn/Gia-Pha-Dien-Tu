-- Phase 1 security hardening.
-- Apply after database-setup-v2.sql.
-- This migration is intentionally additive and does not delete genealogy data.

begin;

alter table public.invite_links
    add column if not exists revoked_at timestamptz;

-- Atomically reserve one invite use. The caller must be a trusted server
-- route; the function intentionally returns only the role to assign.
create or replace function public.consume_invite(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    assigned_role text;
begin
    update public.invite_links
    set used_count = used_count + 1
    where code = p_code
      and revoked_at is null
      and (expires_at is null or expires_at > now())
      and used_count < max_uses
    returning role into assigned_role;

    if assigned_role is null then
        raise exception 'invalid or exhausted invite' using errcode = '22023';
    end if;

    return assigned_role;
end;
$$;

create or replace function public.release_invite(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    update public.invite_links
    set used_count = greatest(used_count - 1, 0)
    where code = p_code and used_count > 0;
end;
$$;

revoke all on function public.consume_invite(text) from public;
revoke all on function public.release_invite(text) from public;
grant execute on function public.consume_invite(text) to service_role;
grant execute on function public.release_invite(text) to service_role;

-- Centralized role check used by RLS and privileged RPCs. SECURITY DEFINER
-- avoids recursive RLS evaluation while the profiles table is protected.
create or replace function public.has_active_role(required_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
          and p.status = 'active'
          and p.role = any(required_roles)
    );
$$;

revoke all on function public.has_active_role(text[]) from public;
grant execute on function public.has_active_role(text[]) to anon, authenticated;

-- Return private profile fields only to an active admin. Normal directory
-- queries use column-level grants and cannot read email addresses.
create or replace function public.admin_list_profiles()
returns table (
    id uuid,
    email text,
    display_name text,
    role text,
    status text,
    person_handle text,
    avatar_url text,
    created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if not public.has_active_role(array['admin']) then
        raise exception 'admin access required' using errcode = '42501';
    end if;

    return query
    select p.id, p.email, p.display_name, p.role, p.status,
           p.person_handle, p.avatar_url, p.created_at
    from public.profiles p
    order by p.created_at asc;
end;
$$;

revoke all on function public.admin_list_profiles() from public;
grant execute on function public.admin_list_profiles() to authenticated;

-- Role and status changes are only available through this checked RPC.
create or replace function public.admin_set_profile_access(
    target_user_id uuid,
    new_role text default null,
    new_status text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if not public.has_active_role(array['admin']) then
        raise exception 'admin access required' using errcode = '42501';
    end if;

    if new_role is not null
       and new_role not in ('admin', 'member', 'editor', 'archivist', 'guest', 'viewer') then
        raise exception 'invalid role' using errcode = '22023';
    end if;

    if new_status is not null
       and new_status not in ('active', 'suspended', 'invited', 'disabled') then
        raise exception 'invalid status' using errcode = '22023';
    end if;

    if new_role is null and new_status is null then
        raise exception 'no access change supplied' using errcode = '22023';
    end if;

    update public.profiles
    set role = coalesce(new_role, role),
        status = coalesce(new_status, status),
        updated_at = now()
    where id = target_user_id;

    if not found then
        raise exception 'profile not found' using errcode = 'P0002';
    end if;
end;
$$;

revoke all on function public.admin_set_profile_access(uuid, text, text) from public;
grant execute on function public.admin_set_profile_access(uuid, text, text) to authenticated;

-- Admin-only export replaces browser-side SELECT * calls that would otherwise
-- require exposing private columns to every authenticated user.
create or replace function public.admin_export_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if not public.has_active_role(array['admin']) then
        raise exception 'admin access required' using errcode = '42501';
    end if;

    return jsonb_build_object(
        'exported_at', now(),
        'people', coalesce((select jsonb_agg(to_jsonb(p)) from public.people p), '[]'::jsonb),
        'families', coalesce((select jsonb_agg(to_jsonb(f)) from public.families f), '[]'::jsonb),
        'profiles', coalesce((select jsonb_agg(to_jsonb(pr)) from public.profiles pr), '[]'::jsonb)
    );
end;
$$;

revoke all on function public.admin_export_data() from public;
grant execute on function public.admin_export_data() to authenticated;

-- Remove broad table grants installed by common Supabase defaults. Public
-- genealogy columns are granted explicitly; contact/private columns are not.
revoke all on table public.people from anon, authenticated;
grant select (
    handle, gramps_id, gender, display_name, surname, first_name, generation,
    chi, birth_year, birth_date, birth_place, death_year, death_date,
    death_place, is_living, is_privacy_filtered, is_patrilineal, families,
    parent_families, hometown, occupation, education, nick_name, tags,
    created_at, updated_at
) on public.people to anon, authenticated;
grant insert, update, delete on public.people to authenticated;

revoke all on table public.families from anon, authenticated;
grant select on public.families to anon, authenticated;
grant insert, update, delete on public.families to authenticated;

revoke all on table public.profiles from anon, authenticated;
grant select (
    id, display_name, role, status, person_handle, avatar_url, created_at, updated_at
) on public.profiles to authenticated;
grant insert (id, email, display_name, avatar_url) on public.profiles to authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated;

revoke all on table public.contributions from anon, authenticated;
grant select, insert, update on public.contributions to authenticated;

-- PEOPLE: public read of the explicitly granted safe columns; only active
-- editors/admins can mutate the tree.
drop policy if exists "anyone can read people" on public.people;
drop policy if exists "authenticated can update people" on public.people;
drop policy if exists "authenticated can insert people" on public.people;
drop policy if exists "admin can delete people" on public.people;
drop policy if exists "public can read safe people columns" on public.people;
drop policy if exists "active tree editors can insert people" on public.people;
drop policy if exists "active tree editors can update people" on public.people;
drop policy if exists "active admins can delete people" on public.people;

create policy "public can read safe people columns" on public.people
for select using (true);

create policy "active tree editors can insert people" on public.people
for insert with check (public.has_active_role(array['admin', 'editor']));

create policy "active tree editors can update people" on public.people
for update
using (public.has_active_role(array['admin', 'editor']))
with check (public.has_active_role(array['admin', 'editor']));

create policy "active admins can delete people" on public.people
for delete using (public.has_active_role(array['admin']));

-- FAMILIES: same mutation boundary as people.
drop policy if exists "anyone can read families" on public.families;
drop policy if exists "authenticated can update families" on public.families;
drop policy if exists "authenticated can insert families" on public.families;
drop policy if exists "admin can delete families" on public.families;
drop policy if exists "public can read families" on public.families;
drop policy if exists "active tree editors can insert families" on public.families;
drop policy if exists "active tree editors can update families" on public.families;
drop policy if exists "active admins can delete families" on public.families;

create policy "public can read families" on public.families
for select using (true);

create policy "active tree editors can insert families" on public.families
for insert with check (public.has_active_role(array['admin', 'editor']));

create policy "active tree editors can update families" on public.families
for update
using (public.has_active_role(array['admin', 'editor']))
with check (public.has_active_role(array['admin', 'editor']));

create policy "active admins can delete families" on public.families
for delete using (public.has_active_role(array['admin']));

-- PROFILES: anonymous users see no profile rows. Active authenticated users
-- can read only the columns granted above. Self-service writes are limited at
-- the privilege layer to display_name/avatar_url.
drop policy if exists "anyone can read profiles" on public.profiles;
drop policy if exists "users can insert own profile" on public.profiles;
drop policy if exists "users or admin can update profile" on public.profiles;
drop policy if exists "authenticated can read safe profiles" on public.profiles;
drop policy if exists "users can create member profile" on public.profiles;
drop policy if exists "users can update own public profile" on public.profiles;

create policy "authenticated can read safe profiles" on public.profiles
for select using (
    auth.uid() = id
    or public.has_active_role(array['admin', 'editor', 'archivist', 'member', 'guest', 'viewer'])
);

create policy "users can create member profile" on public.profiles
for insert with check (
    auth.uid() = id
    and role = 'member'
    and status = 'active'
);

create policy "users can update own public profile" on public.profiles
for update
using (auth.uid() = id and status = 'active')
with check (auth.uid() = id and status = 'active');

-- CONTRIBUTIONS are private to the author and active admins. Suspended users
-- cannot submit new changes.
drop policy if exists "anyone can read contributions" on public.contributions;
drop policy if exists "users can insert contributions" on public.contributions;
drop policy if exists "admin can update contributions" on public.contributions;
drop policy if exists "authors or admins can read contributions" on public.contributions;
drop policy if exists "active users can insert contributions" on public.contributions;
drop policy if exists "active admins can review contributions" on public.contributions;

create policy "authors or admins can read contributions" on public.contributions
for select using (
    author_id = auth.uid()
    or public.has_active_role(array['admin'])
);

create policy "active users can insert contributions" on public.contributions
for insert with check (
    author_id = auth.uid()
    and public.has_active_role(array['admin', 'editor', 'archivist', 'member'])
);

create policy "active admins can review contributions" on public.contributions
for update
using (public.has_active_role(array['admin']))
with check (public.has_active_role(array['admin']));

commit;
