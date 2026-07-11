-- Phase 1-3 verification script.
-- Run this in Supabase SQL Editor after database-setup-v2.sql and both
-- migrations. It performs schema/function/integrity checks. RLS identity
-- checks must be run from the browser/API with accounts of each role.

do $$
declare
    required text[] := array[
        'has_active_role', 'consume_invite', 'release_invite',
        'admin_list_profiles', 'admin_set_profile_access',
        'move_child_transaction', 'add_child_transaction',
        'add_spouse_transaction', 'remove_child_transaction',
        'delete_person_transaction'
    ];
    missing text[];
begin
    select coalesce(array_agg(name order by name), '{}')
      into missing
      from unnest(required) name
     where not exists (
         select 1 from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname = name
     );
    if cardinality(missing) > 0 then
        raise exception 'Missing required functions: %', missing;
    end if;
end $$;

do $$
begin
    if not exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'invite_links'
          and column_name = 'revoked_at'
    ) then
        raise exception 'invite_links.revoked_at is missing';
    end if;
    if not exists (
        select 1 from pg_policies
        where schemaname = 'public' and tablename = 'people'
          and policyname = 'active tree editors can update people'
    ) then
        raise exception 'people mutation RLS policy is missing';
    end if;
    if not exists (
        select 1 from pg_policies
        where schemaname = 'public' and tablename = 'families'
          and policyname = 'active tree editors can update families'
    ) then
        raise exception 'families mutation RLS policy is missing';
    end if;
end $$;

-- Data integrity report. Every returned row requires review before cutover.
select 'orphan family child' as issue, f.handle as family_handle, child as person_handle
from public.families f cross join lateral unnest(f.children) child
left join public.people p on p.handle = child
where p.handle is null
union all
select 'orphan family father', f.handle, f.father_handle
from public.families f left join public.people p on p.handle = f.father_handle
where f.father_handle is not null and p.handle is null
union all
select 'orphan family mother', f.handle, f.mother_handle
from public.families f left join public.people p on p.handle = f.mother_handle
where f.mother_handle is not null and p.handle is null
order by 1, 2, 3;

-- Expected result: zero rows for each query below.
select 'duplicate children in family' as issue, handle, child, count(*)
from public.families cross join lateral unnest(children) child
group by handle, child having count(*) > 1;

select 'invalid lifespan' as issue, handle, birth_year, death_year
from public.people
where birth_year is not null and death_year is not null and death_year < birth_year;

-- Phase 4 checks (run after 202607110003_normalize_family_links.sql).
select 'normalized parent count mismatch' as issue, f.handle
from public.families f
left join public.family_parents fp on fp.family_handle = f.handle
group by f.handle, f.father_handle, f.mother_handle
having count(fp.person_handle) <>
       ((case when f.father_handle is null then 0 else 1 end) +
        (case when f.mother_handle is null then 0 else 1 end));

select 'normalized child count mismatch' as issue, f.handle
from public.families f
left join public.family_children fc on fc.family_handle = f.handle
group by f.handle, f.children
having count(fc.person_handle) <> cardinality(f.children);

-- Manual RLS matrix (run from clients authenticated as anonymous/member/editor/admin):
-- 1. Anonymous: SELECT safe people columns succeeds; INSERT/UPDATE people fails.
-- 2. Member: profiles.role update fails; direct people/families mutation fails.
-- 3. Active editor: RPC add/move/remove succeeds; delete RPC fails.
-- 4. Active admin: all five genealogy RPCs succeed and audit_logs grows.
-- 5. Suspended editor/admin: all mutation RPCs fail.
