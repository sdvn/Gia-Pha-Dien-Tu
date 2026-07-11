-- Remove explicit/default API execution rights from SECURITY DEFINER helpers.
begin;

alter function public.update_updated_at() set search_path = '';
alter function public.handle_new_user() set search_path = '';

revoke all on function public.consume_invite(text) from public, anon, authenticated;
revoke all on function public.release_invite(text) from public, anon, authenticated;
grant execute on function public.consume_invite(text) to service_role;
grant execute on function public.release_invite(text) to service_role;

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.sync_normalized_family_links() from public, anon, authenticated;

revoke all on function public.admin_list_profiles() from public, anon;
revoke all on function public.admin_set_profile_access(uuid, text, text) from public, anon;
revoke all on function public.admin_export_data() from public, anon;

revoke all on function public.add_child_transaction(text, text, int, int, int, boolean, text) from public, anon;
revoke all on function public.add_spouse_transaction(text, text, int, int, int, text, text) from public, anon;
revoke all on function public.move_child_transaction(text, text, text) from public, anon;
revoke all on function public.remove_child_transaction(text, text) from public, anon;
revoke all on function public.delete_person_transaction(text) from public, anon;
revoke all on function public.reorder_children_transaction(text, text[]) from public, anon;
revoke all on function public.update_person_transaction(text, text, int, int, boolean, boolean, boolean) from public, anon;

commit;
