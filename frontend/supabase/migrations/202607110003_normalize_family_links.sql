-- Phase 4: normalized family links.
-- Additive migration: legacy people/families arrays remain available for
-- rollback and are not modified by this file.

begin;

create table if not exists public.family_parents (
    family_handle text not null references public.families(handle) on delete cascade,
    person_handle text not null references public.people(handle) on delete cascade,
    parent_role text not null check (parent_role in ('father', 'mother')),
    created_at timestamptz not null default now(),
    primary key (family_handle, parent_role),
    unique (family_handle, person_handle)
);

create table if not exists public.family_children (
    family_handle text not null references public.families(handle) on delete cascade,
    person_handle text not null references public.people(handle) on delete cascade,
    child_order int not null check (child_order >= 0),
    created_at timestamptz not null default now(),
    primary key (family_handle, person_handle),
    unique (family_handle, child_order)
);

create index if not exists idx_family_parents_person on public.family_parents(person_handle);
create index if not exists idx_family_children_person on public.family_children(person_handle);
create index if not exists idx_family_children_family_order on public.family_children(family_handle, child_order);

-- Backfill parent links. Conflicts are ignored so the migration remains
-- rerunnable after partial execution.
insert into public.family_parents(family_handle, person_handle, parent_role)
select handle, father_handle, 'father'
from public.families
where father_handle is not null
on conflict do nothing;

insert into public.family_parents(family_handle, person_handle, parent_role)
select handle, mother_handle, 'mother'
from public.families
where mother_handle is not null
on conflict do nothing;

-- Backfill child ordering from the existing array position.
insert into public.family_children(family_handle, person_handle, child_order)
select f.handle, child.handle, child.ordinality - 1
from public.families f
cross join lateral unnest(f.children) with ordinality as child(handle, ordinality)
join public.people p on p.handle = child.handle
on conflict do nothing;

alter table public.family_parents enable row level security;
alter table public.family_children enable row level security;

drop policy if exists "public can read family parents" on public.family_parents;
drop policy if exists "public can read family children" on public.family_children;
drop policy if exists "active editors can write family parents" on public.family_parents;
drop policy if exists "active editors can write family children" on public.family_children;

create policy "public can read family parents" on public.family_parents
for select using (true);
create policy "public can read family children" on public.family_children
for select using (true);
create policy "active editors can write family parents" on public.family_parents
for all using (public.has_active_role(array['admin', 'editor']))
with check (public.has_active_role(array['admin', 'editor']));
create policy "active editors can write family children" on public.family_children
for all using (public.has_active_role(array['admin', 'editor']))
with check (public.has_active_role(array['admin', 'editor']));

revoke all on table public.family_parents, public.family_children from anon, authenticated;
grant select on table public.family_parents, public.family_children to anon, authenticated;
grant insert, update, delete on table public.family_parents, public.family_children to authenticated;

commit;
