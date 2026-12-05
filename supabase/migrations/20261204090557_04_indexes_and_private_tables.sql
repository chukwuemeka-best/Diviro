
create index if not exists invites_created_by_idx on public.invites(created_by);
create index if not exists invites_used_by_idx on public.invites(used_by);
create index if not exists library_created_by_idx on public.library_items(created_by);
create index if not exists notices_created_by_idx on public.notices(created_by);
create index if not exists result_log_actor_idx on public.result_log(actor);
create policy platform_owners_locked on public.platform_owners for all to authenticated using (false) with check (false);
create policy project_likes_locked on public.project_likes for all to authenticated using (false) with check (false);
create policy result_attempts_locked on public.result_attempts for all to authenticated using (false) with check (false);
comment on table public.platform_owners is 'DIVIRO owner accounts. Managed only from the Supabase dashboard.';
