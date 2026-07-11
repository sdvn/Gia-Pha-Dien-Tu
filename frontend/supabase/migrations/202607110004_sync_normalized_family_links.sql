-- Phase 4 compatibility bridge.
-- Legacy RPCs continue writing families.children/father_handle/mother_handle;
-- this trigger mirrors those values into the normalized link tables in the
-- same transaction until the frontend is fully migrated.

begin;

create or replace function public.sync_normalized_family_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    delete from public.family_parents where family_handle = new.handle;
    delete from public.family_children where family_handle = new.handle;

    if new.father_handle is not null then
        insert into public.family_parents(family_handle, person_handle, parent_role)
        values (new.handle, new.father_handle, 'father');
    end if;
    if new.mother_handle is not null then
        insert into public.family_parents(family_handle, person_handle, parent_role)
        values (new.handle, new.mother_handle, 'mother');
    end if;

    insert into public.family_children(family_handle, person_handle, child_order)
    select new.handle, child.handle, child.ordinality - 1
    from unnest(coalesce(new.children, '{}')) with ordinality as child(handle, ordinality);

    return new;
end;
$$;

drop trigger if exists families_sync_normalized_links on public.families;
create trigger families_sync_normalized_links
after insert or update of father_handle, mother_handle, children on public.families
for each row execute function public.sync_normalized_family_links();

-- Repair normalized data once after installing the trigger.
update public.families set updated_at = updated_at;

commit;
