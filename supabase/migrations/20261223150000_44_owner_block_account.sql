-- Owner can block/unblock one account. Recorded in the existing audit_log ("Activity"). Already applied live.
create table if not exists public.blocked_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  school_id uuid references public.schools(id) on delete cascade,
  reason text not null default '',
  blocked_at timestamptz not null default now()
);
alter table public.blocked_accounts enable row level security;
revoke all on public.blocked_accounts from public, anon, authenticated;
grant select on public.blocked_accounts to authenticated;
create policy blocked_owner_read on public.blocked_accounts for select to authenticated using (app.is_owner());
drop table if exists public.owner_log;
drop function if exists public.owner_log_action(text, text, text, text, text);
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
  insert into public.audit_log(actor, actor_name, action, target, detail)
  values ((select auth.uid()), 'owner', case when p_block then 'account_blocked' else 'account_unblocked' end, p_user::text,
          jsonb_build_object('name', pr.full_name, 'reason', left(coalesce(p_reason, ''), 300)));
end $$;
revoke all on function public.owner_block_account(uuid, boolean, text) from public, anon;
grant execute on function public.owner_block_account(uuid, boolean, text) to authenticated;
