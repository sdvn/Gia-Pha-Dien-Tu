-- Phase 3: transactional mutations over the current array-based schema.
-- These RPCs are a compatibility step before family_parents/family_children
-- are introduced in the normalization migration.

begin;

create or replace function public.move_child_transaction(
    p_child_handle text,
    p_from_family_handle text,
    p_to_family_handle text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    child_exists boolean;
    from_exists boolean;
    to_exists boolean;
begin
    if not public.has_active_role(array['admin', 'editor']) then
        raise exception 'tree editor access required' using errcode = '42501';
    end if;

    if p_from_family_handle = p_to_family_handle then
        raise exception 'source and destination family must differ' using errcode = '22023';
    end if;

    select exists(select 1 from public.people where handle = p_child_handle)
        into child_exists;
    select exists(select 1 from public.families where handle = p_from_family_handle)
        into from_exists;
    select exists(select 1 from public.families where handle = p_to_family_handle)
        into to_exists;

    if not child_exists then raise exception 'child not found' using errcode = 'P0002'; end if;
    if not from_exists or not to_exists then raise exception 'family not found' using errcode = 'P0002'; end if;

    update public.families
    set children = array_remove(children, p_child_handle), updated_at = now()
    where handle = p_from_family_handle;

    update public.families
    set children = case
        when p_child_handle = any(children) then children
        else array_append(children, p_child_handle)
        end,
        updated_at = now()
    where handle = p_to_family_handle;

    update public.people
    set parent_families = array_append(
            array_remove(parent_families, p_from_family_handle),
            p_to_family_handle
        ),
        updated_at = now()
    where handle = p_child_handle;

    insert into public.audit_logs(actor_id, action, entity_type, entity_id, payload)
    values (
        auth.uid(), 'move_child', 'person', p_child_handle,
        jsonb_build_object('from_family', p_from_family_handle, 'to_family', p_to_family_handle)
    );
end;
$$;

revoke all on function public.move_child_transaction(text, text, text) from public;
grant execute on function public.move_child_transaction(text, text, text) to authenticated;

create or replace function public.add_child_transaction(
    p_child_handle text, p_display_name text, p_gender int, p_generation int,
    p_birth_year int, p_is_patrilineal boolean, p_family_handle text
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
    if not public.has_active_role(array['admin', 'editor']) then
        raise exception 'tree editor access required' using errcode = '42501';
    end if;
    if p_child_handle is null or p_display_name is null or btrim(p_display_name) = ''
       or p_generation < 1 or p_gender not in (1, 2) then
        raise exception 'invalid child data' using errcode = '22023';
    end if;
    if not exists (select 1 from public.families where handle = p_family_handle) then
        raise exception 'family not found' using errcode = 'P0002';
    end if;
    if exists (select 1 from public.people where handle = p_child_handle) then
        raise exception 'person handle already exists' using errcode = '23505';
    end if;
    insert into public.people(
        handle, display_name, gender, generation, birth_year, is_living,
        is_privacy_filtered, is_patrilineal, families, parent_families
    ) values (
        p_child_handle, btrim(p_display_name), p_gender, p_generation, p_birth_year,
        true, false, coalesce(p_is_patrilineal, false), '{}', array[p_family_handle]
    );
    update public.families
    set children = case when p_child_handle = any(children) then children
        else array_append(children, p_child_handle) end, updated_at = now()
    where handle = p_family_handle;
    insert into public.audit_logs(actor_id, action, entity_type, entity_id, payload)
    values (auth.uid(), 'add_child', 'person', p_child_handle,
        jsonb_build_object('family', p_family_handle));
end;
$$;

revoke all on function public.add_child_transaction(text, text, int, int, int, boolean, text) from public;
grant execute on function public.add_child_transaction(text, text, int, int, int, boolean, text) to authenticated;

create or replace function public.add_spouse_transaction(
    p_spouse_handle text, p_spouse_name text, p_spouse_gender int,
    p_generation int, p_birth_year int, p_target_handle text, p_family_handle text
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
    target_families text[];
begin
    if not public.has_active_role(array['admin', 'editor']) then
        raise exception 'tree editor access required' using errcode = '42501';
    end if;
    if p_spouse_gender not in (1, 2) or p_generation < 1
       or p_spouse_name is null or btrim(p_spouse_name) = '' then
        raise exception 'invalid spouse data' using errcode = '22023';
    end if;
    if not exists (select 1 from public.people where handle = p_target_handle) then
        raise exception 'target person not found' using errcode = 'P0002';
    end if;
    if exists (select 1 from public.people where handle = p_spouse_handle)
       or exists (select 1 from public.families where handle = p_family_handle) then
        raise exception 'person or family handle already exists' using errcode = '23505';
    end if;

    insert into public.people(
        handle, display_name, gender, generation, birth_year, is_living,
        is_privacy_filtered, is_patrilineal, families, parent_families
    ) values (
        p_spouse_handle, btrim(p_spouse_name), p_spouse_gender, p_generation,
        p_birth_year, true, false, false, array[p_family_handle], '{}'
    );

    insert into public.families(handle, father_handle, mother_handle, children)
    values (
        p_family_handle,
        case when p_spouse_gender = 1 then p_spouse_handle else p_target_handle end,
        case when p_spouse_gender = 2 then p_spouse_handle else p_target_handle end,
        '{}'
    );

    select families into target_families from public.people where handle = p_target_handle for update;
    update public.people
    set families = case when p_family_handle = any(target_families)
        then target_families else array_append(target_families, p_family_handle) end,
        updated_at = now()
    where handle = p_target_handle;

    insert into public.audit_logs(actor_id, action, entity_type, entity_id, payload)
    values (auth.uid(), 'add_spouse', 'person', p_target_handle,
        jsonb_build_object('spouse', p_spouse_handle, 'family', p_family_handle));
end;
$$;

revoke all on function public.add_spouse_transaction(text, text, int, int, int, text, text) from public;
grant execute on function public.add_spouse_transaction(text, text, int, int, int, text, text) to authenticated;

create or replace function public.remove_child_transaction(
    p_child_handle text, p_family_handle text
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
    if not public.has_active_role(array['admin', 'editor']) then
        raise exception 'tree editor access required' using errcode = '42501';
    end if;
    if not exists (select 1 from public.people where handle = p_child_handle) then
        raise exception 'child not found' using errcode = 'P0002';
    end if;
    if not exists (select 1 from public.families where handle = p_family_handle) then
        raise exception 'family not found' using errcode = 'P0002';
    end if;

    update public.families
    set children = array_remove(children, p_child_handle), updated_at = now()
    where handle = p_family_handle;
    update public.people
    set parent_families = array_remove(parent_families, p_family_handle), updated_at = now()
    where handle = p_child_handle;

    insert into public.audit_logs(actor_id, action, entity_type, entity_id, payload)
    values (auth.uid(), 'remove_child', 'person', p_child_handle,
        jsonb_build_object('family', p_family_handle));
end;
$$;

revoke all on function public.remove_child_transaction(text, text) from public;
grant execute on function public.remove_child_transaction(text, text) to authenticated;

create or replace function public.delete_person_transaction(p_handle text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
    if not public.has_active_role(array['admin']) then
        raise exception 'admin access required' using errcode = '42501';
    end if;
    if not exists (select 1 from public.people where handle = p_handle) then
        raise exception 'person not found' using errcode = 'P0002';
    end if;

    update public.families
    set children = array_remove(children, p_handle), updated_at = now()
    where p_handle = any(children);

    update public.families
    set father_handle = case when father_handle = p_handle then null else father_handle end,
        mother_handle = case when mother_handle = p_handle then null else mother_handle end,
        updated_at = now()
    where father_handle = p_handle or mother_handle = p_handle;

    delete from public.people where handle = p_handle;

    insert into public.audit_logs(actor_id, action, entity_type, entity_id, payload)
    values (auth.uid(), 'delete_person', 'person', p_handle, '{}'::jsonb);
end;
$$;

revoke all on function public.delete_person_transaction(text) from public;
grant execute on function public.delete_person_transaction(text) to authenticated;

create or replace function public.reorder_children_transaction(p_family_handle text, p_children text[])
returns void language plpgsql security definer set search_path = ''
as $$
begin
    if not public.has_active_role(array['admin', 'editor']) then
        raise exception 'tree editor access required' using errcode = '42501';
    end if;
    if not exists (select 1 from public.families where handle = p_family_handle) then
        raise exception 'family not found' using errcode = 'P0002';
    end if;
    if (select count(*) from unnest(coalesce(p_children, '{}'))) <>
       (select count(distinct child) from unnest(coalesce(p_children, '{}')) child) then
        raise exception 'duplicate child handles' using errcode = '22023';
    end if;
    if exists (select 1 from unnest(coalesce(p_children, '{}')) child
               where not exists (select 1 from public.people where handle = child)) then
        raise exception 'child not found' using errcode = 'P0002';
    end if;
    update public.families set children = coalesce(p_children, '{}'), updated_at = now()
    where handle = p_family_handle;
    insert into public.audit_logs(actor_id, action, entity_type, entity_id, payload)
    values (auth.uid(), 'reorder_children', 'family', p_family_handle,
        jsonb_build_object('children', coalesce(p_children, '{}')));
end;
$$;

revoke all on function public.reorder_children_transaction(text, text[]) from public;
grant execute on function public.reorder_children_transaction(text, text[]) to authenticated;

create or replace function public.update_person_transaction(
    p_handle text, p_display_name text default null, p_birth_year int default null,
    p_death_year int default null, p_is_living boolean default null
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
    if not public.has_active_role(array['admin', 'editor']) then
        raise exception 'tree editor access required' using errcode = '42501';
    end if;
    if p_birth_year is not null and p_death_year is not null and p_death_year < p_birth_year then
        raise exception 'death year cannot precede birth year' using errcode = '22023';
    end if;
    update public.people
    set display_name = coalesce(nullif(btrim(p_display_name), ''), display_name),
        birth_year = coalesce(p_birth_year, birth_year),
        death_year = coalesce(p_death_year, death_year),
        is_living = coalesce(p_is_living, is_living), updated_at = now()
    where handle = p_handle;
    if not found then raise exception 'person not found' using errcode = 'P0002'; end if;
    insert into public.audit_logs(actor_id, action, entity_type, entity_id, payload)
    values (auth.uid(), 'update_person', 'person', p_handle,
        jsonb_build_object('display_name', p_display_name, 'birth_year', p_birth_year,
            'death_year', p_death_year, 'is_living', p_is_living));
end;
$$;

revoke all on function public.update_person_transaction(text, text, int, int, boolean) from public;
grant execute on function public.update_person_transaction(text, text, int, int, boolean) to authenticated;

commit;
