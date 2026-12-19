-- Schools that registered and never started any plan (no payment, no code) are removed after 30 days.
-- The admin's own sign-in account is kept, so they can register again. Runs daily at 02:30 via pg_cron. Already applied live.
create or replace function app.purge_pending_schools() returns integer language plpgsql security definer set search_path = '' as $$
declare n integer := 0; r record;
begin
  for r in select s.id, s.name, s.code from public.schools s
           where s.status = 'pending' and s.plan_end is null and s.created_at < now() - interval '30 days'
             and not exists (select 1 from public.payments p where p.school_id = s.id and p.status = 'success')
             and not exists (select 1 from public.access_code_uses a where a.school_id = s.id)
  loop
    insert into public.audit_log(actor, actor_name, action, target, detail) values (null, 'system', 'pending_school_removed', r.id::text, jsonb_build_object('name', r.name, 'code', r.code));
    delete from public.schools where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function app.purge_pending_schools() from public, anon, authenticated;
create extension if not exists pg_cron;
select cron.schedule('purge-pending-schools', '30 2 * * *', $job$select app.purge_pending_schools()$job$);
