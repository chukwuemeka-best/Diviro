-- Public Showcase comments: any signed-in Diviro account may comment on a visible post.
create table public.project_comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null default '',
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index project_comments_project_created_idx on public.project_comments(project_id, created_at);
alter table public.project_comments enable row level security;

grant select on public.project_comments to anon, authenticated;
grant insert, update, delete on public.project_comments to authenticated;

create policy project_comments_read on public.project_comments
  for select to anon, authenticated
  using (exists (
    select 1 from public.projects p
    where p.id = project_id and not p.hidden and app.can_read(p.school_id)
  ));

create policy project_comments_insert on public.project_comments
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.projects p
      where p.id = project_id and not p.hidden
    )
  );

create policy project_comments_update on public.project_comments
  for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));

create policy project_comments_delete on public.project_comments
  for delete to authenticated
  using (author_id = (select auth.uid()));

create function app.fill_project_comment_author() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.author_name := (select full_name from public.profiles where id = new.author_id);
  new.updated_at := now();
  return new;
end $$;
create trigger project_comments_author before insert or update on public.project_comments
for each row execute function app.fill_project_comment_author();
