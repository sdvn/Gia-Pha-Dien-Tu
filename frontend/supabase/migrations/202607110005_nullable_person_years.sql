-- Support explicitly clearing birth/death years without changing omitted fields.
begin;

drop function if exists public.update_person_transaction(text, text, int, int, boolean);

create function public.update_person_transaction(
    p_handle text, p_display_name text default null,
    p_birth_year int default null, p_death_year int default null,
    p_is_living boolean default null,
    p_update_birth_year boolean default false,
    p_update_death_year boolean default false
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
    effective_birth_year int;
    effective_death_year int;
begin
    if not public.has_active_role(array['admin', 'editor']) then
        raise exception 'tree editor access required' using errcode = '42501';
    end if;

    select case when p_update_birth_year then p_birth_year else birth_year end,
           case when p_update_death_year then p_death_year else death_year end
    into effective_birth_year, effective_death_year
    from public.people where handle = p_handle;

    if not found then raise exception 'person not found' using errcode = 'P0002'; end if;
    if effective_birth_year is not null and effective_death_year is not null
       and effective_death_year < effective_birth_year then
        raise exception 'death year cannot precede birth year' using errcode = '22023';
    end if;

    update public.people
    set display_name = coalesce(nullif(btrim(p_display_name), ''), display_name),
        birth_year = case when p_update_birth_year then p_birth_year else birth_year end,
        death_year = case when p_update_death_year then p_death_year else death_year end,
        is_living = coalesce(p_is_living, is_living), updated_at = now()
    where handle = p_handle;

    insert into public.audit_logs(actor_id, action, entity_type, entity_id, payload)
    values (auth.uid(), 'update_person', 'person', p_handle,
        jsonb_build_object('display_name', p_display_name, 'birth_year', p_birth_year,
            'birth_year_changed', p_update_birth_year, 'death_year', p_death_year,
            'death_year_changed', p_update_death_year, 'is_living', p_is_living));
end;
$$;

revoke all on function public.update_person_transaction(text, text, int, int, boolean, boolean, boolean) from public;
grant execute on function public.update_person_transaction(text, text, int, int, boolean, boolean, boolean) to authenticated;

commit;
