-- School website workspace and public links. Publishing remains disabled until isolated public hosting is configured.
create table public.school_websites (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null unique references public.schools(id) on delete cascade,
  site_title text not null check (char_length(site_title) between 3 and 120),
  tagline text not null default '' check (char_length(tagline) <= 160),
  description text not null default '' check (char_length(description) <= 2000),
  status text not null default 'draft' check (status in ('draft','published','paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.school_website_files (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  file_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 180),
  file_bytes bigint not null check (file_bytes > 0),
  mime_type text not null default 'text/plain',
  asset_type text not null check (asset_type in ('html','css','js')),
  created_at timestamptz not null default now()
);
create index school_website_files_school_idx on public.school_website_files(school_id, created_at desc);
create table public.school_public_links (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 80),
  url text not null check (char_length(url) between 8 and 500 and url ~ '^https://'),
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index school_public_links_school_idx on public.school_public_links(school_id, sort, created_at);

alter table public.school_websites enable row level security;
alter table public.school_website_files enable row level security;
alter table public.school_public_links enable row level security;

create policy school_websites_admin_all on public.school_websites for all to authenticated
  using (app.is_admin(school_id)) with check (app.is_admin(school_id));
create policy school_websites_owner_all on public.school_websites for all to authenticated
  using (app.is_owner()) with check (app.is_owner());
create policy school_website_files_admin_all on public.school_website_files for all to authenticated
  using (app.is_admin(school_id)) with check (app.is_admin(school_id));
create policy school_website_files_owner_all on public.school_website_files for all to authenticated
  using (app.is_owner()) with check (app.is_owner());
create policy school_public_links_read on public.school_public_links for select to anon, authenticated
  using (app.can_read(school_id));
create policy school_public_links_admin_write on public.school_public_links for all to authenticated
  using (app.is_admin(school_id)) with check (app.is_admin(school_id));
create policy school_public_links_owner_all on public.school_public_links for all to authenticated
  using (app.is_owner()) with check (app.is_owner());

create or replace function app.used_bytes(sid uuid) returns bigint language sql stable security definer set search_path = '' as $function$
 select coalesce((select sum(file_bytes) from public.notes where school_id = sid),0)
      + coalesce((select sum(file_bytes) from public.library_items where school_id = sid),0)
      + coalesce((select sum(image_bytes) from public.notices where school_id = sid),0)
      + coalesce((select sum(image_bytes) from public.projects where school_id = sid),0)
      + coalesce((select sum(image_bytes) from public.school_gallery where school_id = sid),0)
      + coalesce((select sum(file_bytes) from public.school_website_files where school_id = sid),0)
$function$;

create or replace function public.check_upload(p_school uuid, p_kind text, p_bytes bigint) returns void
language plpgsql stable security definer set search_path = '' as $$
declare ok boolean;
begin
  if p_bytes is null or p_bytes < 1 or p_bytes > 26214400 then raise exception 'File size must be between 1 byte and 25 MB'; end if;
  if p_kind = 'website' and p_bytes > 5242880 then raise exception 'Website source files must be 5 MB or smaller'; end if;
  if app.is_owner() then return; end if;
  ok := case p_kind
    when 'note' then app.is_staff(p_school)
    when 'library' then app.is_staff(p_school)
    when 'notice' then app.is_admin(p_school)
    when 'logo' then app.is_admin(p_school)
    when 'gallery' then app.is_admin(p_school)
    when 'project' then (select app.uid_school()) = p_school
    when 'general' then p_school is null and exists (select 1 from public.profiles p where p.id = auth.uid())
    when 'website' then app.is_admin(p_school)
    else false end;
  if not coalesce(ok,false) then raise exception 'You are not allowed to upload here'; end if;
  if p_kind <> 'general' and not app.can_write(p_school) then raise exception 'plan_inactive: this school plan has ended, uploads are paused'; end if;
  if p_kind not in ('logo', 'general') and app.used_bytes(p_school) + p_bytes > app.limit_bytes(p_school) then raise exception 'storage_full: this school has no storage left'; end if;
end $$;

create or replace function public.file_access(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.notes where file_path = p_path and app.can_read(school_id))
      or exists (select 1 from public.library_items where file_path = p_path and app.can_read(school_id))
      or exists (select 1 from public.notices where image_path = p_path and app.can_read(school_id))
      or exists (select 1 from public.projects where image_path = p_path and not hidden and app.can_read(school_id))
      or exists (select 1 from public.school_gallery where image_path = p_path and app.can_read(school_id))
      or exists (select 1 from public.schools where logo_path = p_path and status = 'active')
      or exists (select 1 from public.profiles where avatar_path = p_path)
      or exists (select 1 from public.school_website_files where file_path = p_path and app.is_admin(school_id))
$$;
grant execute on function public.check_upload(uuid,text,bigint) to authenticated;
grant execute on function public.file_access(text) to anon, authenticated;

-- Explicit Data API privileges; RLS above remains the row-level boundary.
grant select, insert, update, delete on public.school_websites to authenticated;
grant select, insert, update, delete on public.school_website_files to authenticated;
grant select on public.school_public_links to anon, authenticated;
grant insert, update, delete on public.school_public_links to authenticated;

-- Narrow deletion authorization to website assets only; never reuse the broader file_access check here.
create or replace function public.website_file_access(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.school_website_files
    where file_path = p_path and app.is_admin(school_id)
  )
$$;
revoke execute on function public.website_file_access(text) from public, anon;
grant execute on function public.website_file_access(text) to authenticated;
