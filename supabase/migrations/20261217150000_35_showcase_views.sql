-- Applied live as migration 35_showcase_views: unique-device view counter for Showcase posts.
alter table public.projects add column if not exists views integer not null default 0;
create table if not exists public.project_views (project_id uuid not null references public.projects(id) on delete cascade, device text not null, created_at timestamptz not null default now(), primary key (project_id, device));
alter table public.project_views enable row level security;
create or replace function public.view_project(p_project uuid, p_device text) returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if char_length(coalesce(p_device,'')) < 8 then raise exception 'bad device'; end if;
  if not exists (select 1 from public.projects where id = p_project and not hidden and app.can_read(school_id)) then raise exception 'not found'; end if;
  insert into public.project_views(project_id, device) values (p_project, left(p_device,64)) on conflict do nothing;
  select count(*) into n from public.project_views where project_id = p_project;
  update public.projects set views = n where id = p_project;
  return n;
end $$;
grant execute on function public.view_project(uuid, text) to anon, authenticated;
