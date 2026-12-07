-- Push notifications (no account needed to receive), and removing members from a school.
create table public.push_subscriptions (
  endpoint text primary key check (endpoint ~ '^https://' and length(endpoint) < 1000),
  school_id uuid not null references public.schools(id) on delete cascade,
  p256dh text not null check (length(p256dh) between 20 and 200), auth text not null check (length(auth) between 8 and 100),
  user_id uuid default auth.uid(), created_at timestamptz not null default now()
);
create index push_subs_school on public.push_subscriptions (school_id);
alter table public.push_subscriptions enable row level security; -- no policies: only the functions below and the server can touch it

create table public.push_log (
  id bigint generated always as identity primary key, school_id uuid not null references public.schools(id) on delete cascade,
  title text not null, sent int not null default 0, failed int not null default 0, created_at timestamptz not null default now()
);
create index push_log_school on public.push_log (school_id, created_at desc);
alter table public.push_log enable row level security;
create policy push_log_read on public.push_log for select to authenticated using (app.is_admin(school_id) or app.is_console());

create function public.save_push(p_school uuid, p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.schools where id = p_school and status in ('active','pending')) then raise exception 'School not found'; end if;
  insert into public.push_subscriptions(endpoint, school_id, p256dh, auth, user_id) values (p_endpoint, p_school, p_p256dh, p_auth, auth.uid())
  on conflict (endpoint) do update set school_id = excluded.school_id, p256dh = excluded.p256dh, auth = excluded.auth, user_id = excluded.user_id;
end $$;
create function public.drop_push(p_endpoint text) returns void language sql security definer set search_path = '' as
$$ delete from public.push_subscriptions where endpoint = p_endpoint $$;
create function public.can_push(p_school uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select app.is_staff(p_school) and app.can_write(p_school) $$;
revoke execute on function public.save_push(uuid,text,text,text), public.drop_push(text), public.can_push(uuid) from public;
grant execute on function public.save_push(uuid,text,text,text), public.drop_push(text) to anon, authenticated;
grant execute on function public.can_push(uuid) to authenticated;

-- a school admin removes a student or teacher from the school (their account stays, they just lose the school)
create function public.remove_member(p_user uuid) returns void language plpgsql security definer set search_path = '' as $$
declare t public.profiles%rowtype;
begin
  select * into t from public.profiles where id = p_user;
  if not found or t.role not in ('student','teacher') or not (app.is_admin(t.school_id) or app.is_owner() or app.is_worker()) then raise exception 'not allowed'; end if;
  delete from public.profiles where id = p_user;
end $$;
revoke execute on function public.remove_member(uuid) from public, anon; grant execute on function public.remove_member(uuid) to authenticated;
