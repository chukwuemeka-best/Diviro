-- Owner tools: block/unblock one account, and a log of every owner action. Owner-only.
create table if not exists public.blocked_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  school_id uuid references public.schools(id) on delete cascade,
  reason text not null default '',
  blocked_at timestamptz not null default now()
);
create table if not exists public.owner_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  action text not null,
  target_kind text,
  target_id text,
  target_name text,
  detail text
);
alter table public.blocked_accounts enable row level security;
alter table public.owner_log enable row level security;
revoke all on public.blocked_accounts, public.owner_log from public, anon, authenticated;
grant select on public.blocked_accounts, public.owner_log to authenticated;
create policy blocked_owner_read on public.blocked_accounts for select to authenticated using (app.is_owner());
create policy ownerlog_owner_read on public.owner_log for select to authenticated using (app.is_owner());

create or replace function public.owner_log_action(p_action text, p_kind text, p_id text, p_name text, p_detail text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_owner() then raise exception 'owner only'; end if;
  insert into public.owner_log(actor, action, target_kind, target_id, target_name, detail)
  values ((select auth.uid()), left(p_action, 80), left(p_kind, 40), left(p_id, 80), left(p_name, 160), left(coalesce(p_detail, ''), 500));
end $$;

create or replace function public.owner_block_account(p_user uuid, p_block boolean, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare pr record;
begin
  if not app.is_owner() then raise exception 'owner only'; end if;
  select id, full_name, school_id into pr from public.profiles where id = p_user;
  if pr.id is null then raise exception 'account not found'; end if;
  if exists (select 1 from public.platform_owners where user_id = p_user) then raise exception 'an owner account cannot be blocked'; end if;
  if p_block then
    insert into public.blocked_accounts(user_id, school_id, reason) values (p_user, pr.school_id, left(coalesce(p_reason, ''), 300))
    on conflict (user_id) do update set reason = excluded.reason, blocked_at = now();
    update auth.users set banned_until = 'infinity' where id = p_user;
    delete from auth.sessions where user_id = p_user;
  else
    delete from public.blocked_accounts where user_id = p_user;
    update auth.users set banned_until = null where id = p_user;
  end if;
  insert into public.owner_log(actor, action, target_kind, target_id, target_name, detail)
  values ((select auth.uid()), case when p_block then 'Blocked account' else 'Unblocked account' end, 'account', p_user::text, pr.full_name, left(coalesce(p_reason, ''), 300));
end $$;

revoke all on function public.owner_log_action(text, text, text, text, text), public.owner_block_account(uuid, boolean, text) from public, anon;
grant execute on function public.owner_log_action(text, text, text, text, text), public.owner_block_account(uuid, boolean, text) to authenticated;
