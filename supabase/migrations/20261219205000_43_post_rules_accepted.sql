-- Remembers that an account tapped "Agree and continue" on the post rules (shown once, at the first post). Already applied live.
alter table public.profiles add column if not exists post_rules_at timestamptz;
create or replace function public.accept_post_rules() returns timestamptz language plpgsql security definer set search_path = '' as $$
declare t timestamptz := now();
begin
  if (select auth.uid()) is null then raise exception 'sign in first'; end if;
  update public.profiles set post_rules_at = coalesce(post_rules_at, t) where id = (select auth.uid());
  return t;
end $$;
revoke all on function public.accept_post_rules() from public, anon;
grant execute on function public.accept_post_rules() to authenticated;
