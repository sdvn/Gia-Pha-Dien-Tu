-- Keep public RSVP reads while limiting write checks to authenticated users,
-- without an overlapping SELECT policy from a FOR ALL rule.
begin;

drop policy if exists "users manage own rsvp" on public.event_rsvps;

create policy "users insert own rsvp" on public.event_rsvps
for insert to authenticated
with check ((select auth.uid()) = user_id);

create policy "users update own rsvp" on public.event_rsvps
for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "users delete own rsvp" on public.event_rsvps
for delete to authenticated
using ((select auth.uid()) = user_id);

commit;
