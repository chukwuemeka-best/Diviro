-- Preserve DIVIRO owner profile photos without creating a school profile row.
-- Owner accounts are stored in platform_owners and intentionally have no profiles row.
-- Their avatar path is stored in Auth user metadata; only a verified platform owner
-- can make that path readable through file_access.

create or replace function public.file_access(p_path text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (select 1 from public.notes where file_path = p_path and app.can_read(school_id))
      or exists (select 1 from public.library_items where file_path = p_path and app.can_read(school_id))
      or exists (select 1 from public.notices where image_path = p_path and app.can_read(school_id))
      or exists (select 1 from public.projects where image_path = p_path and not hidden and app.can_read(school_id))
      or exists (select 1 from public.school_gallery where image_path = p_path and app.can_read(school_id))
      or exists (select 1 from public.schools where logo_path = p_path and status = 'active')
      or exists (select 1 from public.profiles where avatar_path = p_path)
      or exists (
        select 1
        from auth.users u
        join public.platform_owners po on po.user_id = u.id
        where u.raw_user_meta_data ->> 'avatar_path' = p_path
      )
      or exists (select 1 from public.school_website_files where file_path = p_path and app.is_admin(school_id))
$function$;
