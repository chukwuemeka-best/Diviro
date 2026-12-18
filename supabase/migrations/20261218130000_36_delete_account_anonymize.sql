-- Deleting an account keeps the school's work but removes the person's name from it.
create or replace function public.delete_my_account()
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare uid uuid := (select auth.uid()); p public.profiles%rowtype;
begin
  if uid is null then raise exception 'sign in first'; end if;
  select * into p from public.profiles where id = uid;
  if found and p.role = 'admin' and not exists (select 1 from public.profiles where school_id = p.school_id and role = 'admin' and id <> uid) then
    raise exception 'you are the only admin of this school. Add another admin first, or ask DIVIRO to close the school';
  end if;
  update public.notes set author_name = 'Former teacher' where author_id = uid;
  update public.library_items set created_by_name = 'Former teacher' where created_by = uid;
  update public.project_comments set author_name = 'Former member', author_username = 'former' where author_id = uid;
  delete from auth.users where id = uid;
end $function$;
