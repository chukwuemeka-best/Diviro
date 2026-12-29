-- Showcase audience: every post is either 'public' (everyone on DIVIRO) or 'school' (only people of that school).
-- A school sets its default for new posts, and can lock posting to "school only".

alter table public.school_settings
  add column if not exists showcase_audience text not null default 'public' check (showcase_audience in ('public','school')),
  add column if not exists showcase_lock boolean not null default false;

alter table public.projects add column if not exists audience text check (audience in ('public','school'));
update public.projects set audience = 'public' where audience is null;
alter table public.projects alter column audience set not null;

-- Who may see a school-only post: members and staff of that school, and anyone who has opened that school
-- in the app (the app sends the chosen school in the x-school-id header). Public posts are visible as before.
create or replace function app.post_visible(sid uuid, aud text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(aud, 'public') = 'public'
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.school_id = sid)
    or exists (select 1 from public.memberships m where m.school_id = sid and m.user_id = (select auth.uid()))
    or coalesce(nullif(current_setting('request.headers', true), '')::json->>'x-school-id', '') = sid::text
    or app.is_owner() or app.is_console() or app.is_worker()
$$;
grant execute on function app.post_visible(uuid, text) to anon, authenticated;

-- New posts take the school's default, or "school" when the school has locked it.
create or replace function app.project_audience() returns trigger language plpgsql security definer set search_path = '' as $$
declare s record;
begin
  select showcase_audience, showcase_lock into s from public.school_settings where school_id = new.school_id;
  if coalesce(s.showcase_lock, false) then new.audience := 'school';
  elsif new.audience is null then new.audience := coalesce(s.showcase_audience, 'public');
  end if;
  return new;
end $$;
drop trigger if exists projects_audience on public.projects;
create trigger projects_audience before insert or update of audience on public.projects
  for each row execute function app.project_audience();

-- When a school turns the lock on, its existing posts become school-only too.
create or replace function app.showcase_lock_apply() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.showcase_lock and not coalesce(old.showcase_lock, false) then
    update public.projects set audience = 'school' where school_id = new.school_id and audience <> 'school';
  end if;
  return new;
end $$;
drop trigger if exists school_settings_showcase_lock on public.school_settings;
create trigger school_settings_showcase_lock after update of showcase_lock on public.school_settings
  for each row execute function app.showcase_lock_apply();

-- Reading posts
drop policy if exists projects_read on public.projects;
create policy projects_read on public.projects for select using (
  ((not hidden) and app.can_read(school_id) and app.post_visible(school_id, audience))
  or author_id = (select auth.uid()) or app.is_admin(school_id));

-- Comments follow the post
drop policy if exists pc_read on public.project_comments;
create policy pc_read on public.project_comments for select using (exists (
  select 1 from public.projects p where p.id = project_comments.project_id and p.school_id = project_comments.school_id
    and not p.hidden and app.can_read(p.school_id) and app.post_visible(p.school_id, p.audience)));
drop policy if exists pc_insert on public.project_comments;
create policy pc_insert on public.project_comments for insert with check (
  author_id = (select auth.uid()) and exists (
    select 1 from public.projects p where p.id = project_comments.project_id and p.school_id = project_comments.school_id
      and not p.hidden and app.can_read(p.school_id) and app.post_visible(p.school_id, p.audience)));

-- Likes, views and reports follow the post
create or replace function public.like_project(p_project uuid, p_device text) returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if char_length(coalesce(p_device,'')) < 8 then raise exception 'bad device'; end if;
  if not exists (select 1 from public.projects where id = p_project and not hidden and app.can_read(school_id) and app.post_visible(school_id, audience)) then raise exception 'not found'; end if;
  insert into public.project_likes(project_id, device) values (p_project, left(p_device,64)) on conflict do nothing;
  select count(*) into n from public.project_likes where project_id = p_project;
  update public.projects set likes = n where id = p_project;
  return n;
end $$;
create or replace function public.view_project(p_project uuid, p_device text) returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if char_length(coalesce(p_device,'')) < 8 then raise exception 'bad device'; end if;
  if not exists (select 1 from public.projects where id = p_project and not hidden and app.can_read(school_id) and app.post_visible(school_id, audience)) then raise exception 'not found'; end if;
  insert into public.project_views(project_id, device) values (p_project, left(p_device,64)) on conflict do nothing;
  select count(*) into n from public.project_views where project_id = p_project;
  update public.projects set views = n where id = p_project;
  return n;
end $$;
create or replace function public.report_project(p_project uuid, p_device text, p_reason text default '') returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if char_length(coalesce(p_device,'')) < 8 then raise exception 'bad device'; end if;
  if not exists (select 1 from public.projects where id = p_project and app.can_read(school_id) and app.post_visible(school_id, audience)) then raise exception 'not found'; end if;
  insert into public.post_reports(project_id, device, reason) values (p_project, left(p_device,64), left(coalesce(p_reason,''),200)) on conflict do nothing;
  select count(*) into n from public.post_reports where project_id = p_project;
  return n;
end $$;
