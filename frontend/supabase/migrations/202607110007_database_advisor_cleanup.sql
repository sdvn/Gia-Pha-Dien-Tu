-- Index foreign keys used by joins/deletes and avoid overlapping SELECT RLS
-- policies on normalized family-link tables.
begin;

create index if not exists idx_audit_logs_actor_id on public.audit_logs(actor_id);
create index if not exists idx_comments_author_id on public.comments(author_id);
create index if not exists idx_comments_parent_id on public.comments(parent_id);
create index if not exists idx_contributions_author_id on public.contributions(author_id);
create index if not exists idx_contributions_reviewed_by on public.contributions(reviewed_by);
create index if not exists idx_invite_links_created_by on public.invite_links(created_by);
create index if not exists idx_media_uploader_id on public.media(uploader_id);
create index if not exists idx_posts_author_id on public.posts(author_id);

drop policy if exists "active editors can write family parents" on public.family_parents;
drop policy if exists "active editors can write family children" on public.family_children;

create policy "active editors can insert family parents" on public.family_parents
for insert to authenticated
with check (public.has_active_role(array['admin', 'editor']));
create policy "active editors can update family parents" on public.family_parents
for update to authenticated
using (public.has_active_role(array['admin', 'editor']))
with check (public.has_active_role(array['admin', 'editor']));
create policy "active editors can delete family parents" on public.family_parents
for delete to authenticated
using (public.has_active_role(array['admin', 'editor']));

create policy "active editors can insert family children" on public.family_children
for insert to authenticated
with check (public.has_active_role(array['admin', 'editor']));
create policy "active editors can update family children" on public.family_children
for update to authenticated
using (public.has_active_role(array['admin', 'editor']))
with check (public.has_active_role(array['admin', 'editor']));
create policy "active editors can delete family children" on public.family_children
for delete to authenticated
using (public.has_active_role(array['admin', 'editor']));

commit;
