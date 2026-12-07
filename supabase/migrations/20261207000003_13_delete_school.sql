-- A school admin (or the owner) can delete a school. Its members' accounts are deleted too.
create function public.delete_school(p_school uuid, p_name text) returns void language plpgsql security definer set search_path = '' as $$
declare s public.schools%rowtype; ids uuid[];
begin
  select * into s from public.schools where id = p_school;
  if not found then raise exception 'School not found'; end if;
  if not (app.is_admin(p_school) or app.is_owner()) then raise exception 'not allowed'; end if;
  if lower(trim(p_name)) <> lower(s.name) then raise exception 'The name you typed does not match the school name'; end if;
  select coalesce(array_agg(id), '{}') into ids from public.profiles where school_id = p_school and role in ('student','teacher','admin');
  insert into public.audit_log(actor, actor_name, action, target, detail)
    values (auth.uid(), case when app.is_owner() then 'owner' else 'school admin' end, 'school_deleted', p_school::text, jsonb_build_object('name', s.name, 'code', s.code, 'members', cardinality(ids)));
  delete from public.schools where id = p_school;
  delete from auth.users u where u.id = any(ids) and not exists (select 1 from public.platform_owners o where o.user_id = u.id) and not exists (select 1 from public.platform_workers w where w.user_id = u.id);
end $$;
revoke execute on function public.delete_school(uuid, text) from public, anon;
grant execute on function public.delete_school(uuid, text) to authenticated;
